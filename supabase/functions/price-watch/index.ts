// Steam indirim takibi (pg_cron, her sabah 09:00 TR): kütüphanelerde "planned" (istek listesi / sırada) olan
// ve sahip olunmayan Steam oyunlarının Türkiye fiyatlarını 50'şerlik toplu isteklerle alır. Yeni indirim ya da
// daha düşük fiyat görülünce oyunu bekleyenlere bildirim yazar. İlk görülen fiyat yalnızca kaydedilir.

import { adminClient, json } from "../_shared/http.ts";

const BATCH = 50;

interface PriceOverview {
  currency: string;
  initial: number;
  final: number;
  discount_percent: number;
}

interface Note {
  user_id: string;
  actor_id: null;
  kind: string;
  title: string;
  body: string;
  url: string;
}

const money = (cents: number, currency: string) =>
  currency === "USD" ? `$${(cents / 100).toFixed(2)}` : `${(cents / 100).toFixed(2)} ${currency}`;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

Deno.serve(async () => {
  const db = adminClient();
  try {
    const { data: rows, error } = await db
      .from("user_library")
      .select("media_id, user_id")
      .eq("status", "planned")
      .eq("owned", false)
      .limit(20000);
    if (error) throw error;
    const watchers = new Map<string, string[]>();
    for (const r of rows ?? []) watchers.set(r.media_id, [...(watchers.get(r.media_id) ?? []), r.user_id]);

    // Steam kimliği olan oyunlar
    const ids = [...watchers.keys()];
    const games: { id: string; title: string; appid: number }[] = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await db
        .from("media_items")
        .select("id, title, metadata")
        .in("id", ids.slice(i, i + 300))
        .eq("type", "game");
      for (const m of data ?? []) {
        const appid = (m.metadata as Record<string, unknown> | null)?.steam_appid;
        if (typeof appid === "number") games.push({ id: m.id, title: m.title, appid });
      }
    }

    const { data: prevRows } = await db.from("game_prices").select("*");
    const prev = new Map((prevRows ?? []).map((p) => [p.media_id as string, p]));

    let priced = 0;
    const notes: Note[] = [];
    for (let i = 0; i < games.length; i += BATCH) {
      const part = games.slice(i, i + BATCH);
      const res = await fetch(
        `https://store.steampowered.com/api/appdetails?appids=${part.map((g) => g.appid).join(",")}&cc=tr&filters=price_overview`,
      );
      if (!res.ok) {
        console.warn("Steam fiyat isteği başarısız:", res.status);
        continue;
      }
      const data = (await res.json()) as Record<string, { success: boolean; data?: unknown }>;
      const upserts = [];
      for (const g of part) {
        const po = (data[String(g.appid)]?.data as { price_overview?: PriceOverview } | undefined)?.price_overview;
        if (!po) continue; // ücretsiz ya da satışta değil
        const before = prev.get(g.id);
        const lowest = Math.min(po.final, (before?.lowest_cents as number | undefined) ?? po.final);
        upserts.push({
          media_id: g.id,
          steam_appid: g.appid,
          currency: po.currency,
          initial_cents: po.initial,
          final_cents: po.final,
          discount_percent: po.discount_percent,
          lowest_cents: lowest,
          updated_at: new Date().toISOString(),
        });
        // Bildirim: yeni indirim ya da indirimdeyken daha da düşen fiyat (ilk kayıtta değil).
        const newSale =
          !!before &&
          po.discount_percent > 0 &&
          ((before.discount_percent as number) === 0 || po.final < (before.final_cents as number));
        if (newSale) {
          // Önceden gördüğümüz en düşük fiyatın da altındaysa belirt.
          const allTimeLow = po.final < (before.lowest_cents as number);
          for (const user_id of watchers.get(g.id) ?? []) {
            notes.push({
              user_id,
              actor_id: null,
              kind: "release",
              title: g.title,
              body: `%${po.discount_percent} indirimde: ${money(po.final, po.currency)}${allTimeLow ? " · gördüğümüz en düşük fiyat" : ""}`,
              url: `/media/${g.id}`,
            });
          }
        }
      }
      if (upserts.length) {
        const { error: upErr } = await db.from("game_prices").upsert(upserts);
        if (upErr) throw upErr;
        priced += upserts.length;
      }
      // Steam'i yormamak için gruplar arası kısa bekleme.
      await pause(1500);
    }

    for (let i = 0; i < notes.length; i += 500) {
      const { error: nErr } = await db.from("notifications").insert(notes.slice(i, i + 500));
      if (nErr) throw nErr;
    }
    if (notes.length > 0) {
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).catch(() => {});
    }
    return json({ games: games.length, priced, notified: notes.length });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
