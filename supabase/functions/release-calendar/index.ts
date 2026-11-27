// Takvim işi (pg_cron, her sabah 07:00 TR): kütüphanelerdeki içeriklerin yaklaşan tarihlerini tazeler
// ve günü gelen olaylar için içeriği kütüphanesinde tutanlara bildirim yazar.
// Gövdeye güvenmez; bir içerik 20 saatte bir taranır, tekrar çağrılması zararsızdır.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { anilistNextEpisode } from "../_shared/anilist.ts";
import { adminClient, json } from "../_shared/http.ts";
import { igdbIdForSteam, igdbReleaseDate } from "../_shared/igdb.ts";
import { tmdbUpcoming, type UpcomingEvent } from "../_shared/tmdb.ts";

const RECHECK_MS = 20 * 60 * 60 * 1000;
const BUDGET_MS = 100_000;
const CONCURRENCY = 4;

/** Türkiye'ye göre bugün (YYYY-MM-DD). */
const todayTr = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

interface Media {
  id: string;
  type: string;
  title: string;
  metadata: Record<string, unknown> | null;
}

/** Hangi durumdaki kayıtlar takvime girer: diziler bitmiş olsa da yeni sezon için izlenir. */
const WATCH_STATUSES: Record<string, string[]> = {
  movie: ["planned", "in_progress"],
  tv: ["planned", "in_progress", "completed"],
  anime: ["planned", "in_progress", "completed"],
  game: ["planned", "in_progress"],
};

/** IGDB saniyede ~4 istek kabul ediyor: oyun isteklerini 300 ms aralıkla sıraya koy. */
let nextIgdb = 0;
async function igdbSlot<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextIgdb - now);
  nextIgdb = Math.max(now, nextIgdb) + 300;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return fn();
}

async function eventsFor(m: Media): Promise<UpcomingEvent[]> {
  const meta = m.metadata ?? {};
  if (m.type === "anime" && typeof meta.anilist_id === "number") {
    const e = await anilistNextEpisode(meta.anilist_id);
    if (e) return [e];
  }
  if ((m.type === "movie" || m.type === "tv" || m.type === "anime") && typeof meta.tmdb_id === "number") {
    const t = meta.tmdb_type === "movie" ? "movie" : "tv";
    return tmdbUpcoming(t, meta.tmdb_id);
  }
  if (m.type === "game") {
    let igdbId = typeof meta.igdb_id === "number" ? meta.igdb_id : null;
    if (!igdbId && typeof meta.steam_appid === "number") {
      const appId = meta.steam_appid;
      igdbId = await igdbSlot(() => igdbIdForSteam(appId));
    }
    if (!igdbId) return [];
    const id = igdbId;
    const date = await igdbSlot(() => igdbReleaseDate(id));
    if (!date) return [];
    // IGDB kesin tarihi olmayan oyunlara yıl / çeyrek sonunu koyar (31 Aralık, 31 Mart…): bunlar tahmini.
    const approx = /-(12-31|03-31|06-30|09-30)$/.test(date);
    return [{ kind: "release", date, label: approx ? `Tahmini: ${date.slice(0, 4)}` : "Çıkış" }];
  }
  return [];
}

async function candidates(db: SupabaseClient): Promise<Media[]> {
  const { data: rows, error } = await db
    .from("user_library")
    .select("media_id, status")
    .in("status", ["planned", "in_progress", "completed"])
    .limit(20000);
  if (error) throw error;
  const statusesByMedia = new Map<string, Set<string>>();
  for (const r of rows ?? []) {
    const s = statusesByMedia.get(r.media_id) ?? new Set<string>();
    s.add(r.status);
    statusesByMedia.set(r.media_id, s);
  }
  const ids = [...statusesByMedia.keys()];
  const media: Media[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db
      .from("media_items")
      .select("id, type, title, metadata")
      .in("id", ids.slice(i, i + 300))
      .in("type", Object.keys(WATCH_STATUSES));
    for (const m of (data ?? []) as Media[]) {
      const wanted = WATCH_STATUSES[m.type] ?? [];
      if ([...(statusesByMedia.get(m.id) ?? [])].some((s) => wanted.includes(s))) media.push(m);
    }
  }
  return media;
}

Deno.serve(async () => {
  const started = Date.now();
  const db = adminClient();
  const today = todayTr();
  let checked = 0;
  const failed: string[] = [];

  try {
    const media = await candidates(db);
    const { data: checks } = await db.from("media_event_checks").select("media_id, checked_at");
    const lastCheck = new Map((checks ?? []).map((c) => [c.media_id, Date.parse(c.checked_at)]));
    const due = media
      .filter((m) => Date.now() - (lastCheck.get(m.id) ?? 0) > RECHECK_MS)
      .sort((a, b) => (lastCheck.get(a.id) ?? 0) - (lastCheck.get(b.id) ?? 0));

    // 1) Tarihleri tazele
    const queue = [...due];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (queue.length && Date.now() - started < BUDGET_MS) {
          const m = queue.shift()!;
          try {
            const events = (await eventsFor(m)).filter((e) => e.date >= today);
            // Bildirilmemiş eski tahminleri sil (tarih kaymış olabilir), yenilerini ekle; bildirilenler kalır.
            await db.from("media_events").delete().eq("media_id", m.id).eq("notified", false).gte("event_date", today);
            if (events.length) {
              await db.from("media_events").upsert(
                events.map((e) => ({
                  media_id: m.id,
                  kind: e.kind,
                  event_date: e.date,
                  label: e.label,
                  // Tahmini tarihlerde o gün bildirim gönderme.
                  notified: e.label.startsWith("Tahmini"),
                })),
                { onConflict: "media_id,kind,event_date", ignoreDuplicates: true },
              );
            }
            await db.from("media_event_checks").upsert({ media_id: m.id, checked_at: new Date().toISOString() });
            checked++;
          } catch (e) {
            console.warn("Takvim taranamadı:", m.title, e);
            failed.push(`${m.title}: ${String(e).slice(0, 120)}`);
          }
        }
      }),
    );

    // 2) Günü gelenler için bildirim
    const { data: todays } = await db
      .from("media_events")
      .select("media_id, kind, event_date, label, media:media_items(title, type)")
      .eq("event_date", today)
      .eq("notified", false);
    let notified = 0;
    for (const e of (todays ?? []) as unknown as {
      media_id: string;
      kind: string;
      event_date: string;
      label: string;
      media: { title: string; type: string } | null;
    }[]) {
      const wanted = WATCH_STATUSES[e.media?.type ?? ""] ?? ["planned", "in_progress"];
      // Film / oyun çıkışı yalnızca bekleyenlere; dizi bölümü / sezonu izleyenlere ve bitirenlere.
      const statuses = e.kind === "release" ? wanted.filter((s) => s !== "completed") : wanted;
      const { data: owners } = await db
        .from("user_library")
        .select("user_id")
        .eq("media_id", e.media_id)
        .in("status", statuses);
      const rows = (owners ?? []).map((o) => ({
        user_id: o.user_id,
        actor_id: null,
        kind: "release",
        title: e.media?.title ?? "Takvim",
        body: `Bugün: ${e.label}`,
        url: `/media/${e.media_id}`,
      }));
      if (rows.length) {
        const { error } = await db.from("notifications").insert(rows);
        if (error) throw error;
        notified += rows.length;
      }
      await db
        .from("media_events")
        .update({ notified: true })
        .eq("media_id", e.media_id)
        .eq("kind", e.kind)
        .eq("event_date", e.event_date);
    }
    if (notified > 0) {
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).catch(() => {});
    }

    return json({
      candidates: media.length,
      due: due.length,
      checked,
      failed: failed.length, firstErrors: failed.slice(0, 3),
      notified,
      remaining: queue.length,
    });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
