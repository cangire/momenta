// "Platforma geldi" (pg_cron, her sabah 08:00 TR): izleyeceğim / izliyorum listelerindeki film, dizi ve animelerin
// Türkiye platformlarını TMDB'den kontrol eder. Yeni bir abonelik ya da ücretsiz platform eklendiyse içeriği
// listesinde tutanlara bildirim yazar ve detay sayfasındaki "Nerede izlenir?" bilgisini de tazeler.
// İlk kontrolde yalnızca mevcut durum kaydedilir (bildirim gitmez). Gövdeye güvenmez; tekrar çağrılması zararsız.

import { allRows } from "../_shared/all-rows.ts";
import { adminClient, internalOnly, json, pokeSendPush } from "../_shared/http.ts";
import { tmdbProviders } from "../_shared/tmdb.ts";
import { withLang, localesOf, pick } from "../_shared/i18n.ts";

const RECHECK_MS = 20 * 60 * 60 * 1000;
const BUDGET_MS = 100_000;
const CONCURRENCY = 6;

interface Media {
  id: string;
  title: string;
  type: string;
  metadata: Record<string, unknown> | null;
}

Deno.serve(withLang(async (req) => {
  const started = Date.now();
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;
  let checked = 0;
  let notified = 0;
  const failed: string[] = [];

  try {
    // Adaylar: izleyeceğim (film, dizi, anime) ve izliyorum (dizi, anime).
    const rows = await allRows<{ media_id: string }>((from, to) =>
      db
        .from("user_library")
        .select("media_id")
        .in("status", ["planned", "in_progress"])
        .order("user_id")
        .order("media_id")
        .range(from, to)
    );
    const ids = [...new Set(rows.map((r) => r.media_id))];
    const media: Media[] = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await db
        .from("media_items")
        .select("id, title, type, metadata")
        .in("id", ids.slice(i, i + 300))
        .in("type", ["movie", "tv", "anime"]);
      for (const m of (data ?? []) as Media[]) if (typeof m.metadata?.tmdb_id === "number") media.push(m);
    }

    const checks = await allRows<{ media_id: string; providers: string[]; checked_at: string }>((from, to) =>
      db.from("availability_checks").select("media_id, providers, checked_at").order("media_id").range(from, to)
    );
    const prev = new Map(checks.map((c) => [c.media_id, c]));
    const due = media
      .filter((m) => Date.now() - Date.parse(prev.get(m.id)?.checked_at ?? "1970-01-01") > RECHECK_MS)
      .sort(
        (a, b) =>
          Date.parse(prev.get(a.id)?.checked_at ?? "1970-01-01") -
          Date.parse(prev.get(b.id)?.checked_at ?? "1970-01-01"),
      );

    const queue = [...due];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (queue.length && Date.now() - started < BUDGET_MS) {
          const m = queue.shift()!;
          try {
            const type = m.metadata?.tmdb_type === "movie" ? "movie" : "tv";
            const { providers, link } = await tmdbProviders(type, m.metadata!.tmdb_id as number);
            const watchable = [
              ...new Set(providers.filter((p) => p.kind === "stream" || p.kind === "free").map((p) => p.provider)),
            ];
            const before = prev.get(m.id);
            const added = before ? watchable.filter((p) => !(before.providers as string[]).includes(p)) : [];

            if (added.length) {
              const { data: owners } = await db
                .from("user_library")
                .select("user_id")
                .eq("media_id", m.id)
                .in("status", ["planned", "in_progress"]);
              const langs = await localesOf(db, (owners ?? []).map((o) => o.user_id as string));
              const rows = (owners ?? []).map((o) => ({
                user_id: o.user_id,
                actor_id: null,
                kind: "release",
                title: m.title,
                body: pick(
                  langs.get(o.user_id as string) ?? "tr",
                  `Şimdi izlenebilir: ${added.join(", ")}`,
                  `Now available on: ${added.join(", ")}`,
                ),
                url: `/media/${m.id}`,
              }));
              if (rows.length) {
                await db.from("notifications").insert(rows);
                notified += rows.length;
              }
            }

            // Detay sayfasındaki Türkiye platformlarını da tazele (detay önbelleği beklemeden doğru görünsün).
            await db.from("availability").delete().eq("media_id", m.id).eq("country", "TR");
            if (providers.length) {
              await db.from("availability").insert(
                providers.map((p) => ({
                  media_id: m.id,
                  country: "TR",
                  provider: p.provider,
                  kind: p.kind,
                  provider_logo_url: p.logo_url,
                  display_priority: p.display_priority,
                  url: link,
                })),
              );
            }
            await db
              .from("availability_checks")
              .upsert({ media_id: m.id, providers: watchable, checked_at: new Date().toISOString() });
            checked++;
          } catch (e) {
            failed.push(`${m.title}: ${String(e).slice(0, 100)}`);
          }
        }
      }),
    );

    if (notified > 0) {
      await pokeSendPush(db);
    }
    return json({
      candidates: media.length,
      due: due.length,
      checked,
      notified,
      failed: failed.slice(0, 3),
      remaining: queue.length,
    });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
}));
