// İndirim takibi (pg_cron, her sabah 09:00 TR): kütüphanelerde "planned" (istek listesi / sırada) olan ve sahip
// olunmayan oyunların fiyatlarını alır. Önce IsThereAnyDeal (mağazalar arası, Türkiye fiyatları; en ucuz mağaza),
// ITAD'de bulunmayan Steam oyunları için Steam'in kendi fiyatı. Yeni indirim görülünce oyunu bekleyenlere bildirim
// yazar: bir indirim için bir kez, kişi başına günde tek bildirim. İlk görülen fiyat yalnızca kaydedilir.

import { mergeMetadata } from "../_shared/metadata.ts";
import { type Sale, saleNotice, shouldNotifySale } from "../_shared/sale-notice.ts";
import { allRows } from "../_shared/all-rows.ts";
import { adminClient, internalOnly, json, pokeSendPush } from "../_shared/http.ts";
import { itadEnabled, itadLookup, itadPrices } from "../_shared/itad.ts";
import { withLang, localesOf } from "../_shared/i18n.ts";

const STEAM_BATCH = 50;
/** Bir çalışmada en fazla bu kadar oyunun ITAD kimliği aranır (geri kalanı ertesi gün). */
const LOOKUP_LIMIT = 150;

interface PriceOverview {
  currency: string;
  initial: number;
  final: number;
  discount_percent: number;
}

interface Quote {
  currency: string;
  initial: number;
  final: number;
  cut: number;
  shop: string;
  url: string | null;
}

interface Game {
  id: string;
  title: string;
  appid: number | null;
  itadId: string | null;
  meta: Record<string, unknown>;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

Deno.serve(withLang(async (req) => {
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;
  try {
    const rows = await allRows<{ media_id: string; user_id: string }>((from, to) =>
      db
        .from("user_library")
        .select("media_id, user_id")
        .eq("status", "planned")
        .eq("owned", false)
        .order("user_id")
        .order("media_id")
        .range(from, to)
    );
    const watchers = new Map<string, string[]>();
    for (const r of rows) watchers.set(r.media_id, [...(watchers.get(r.media_id) ?? []), r.user_id]);

    const ids = [...watchers.keys()];
    const games: Game[] = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await db
        .from("media_items")
        .select("id, title, metadata")
        .in("id", ids.slice(i, i + 300))
        .eq("type", "game");
      for (const m of data ?? []) {
        const meta = (m.metadata ?? {}) as Record<string, unknown>;
        games.push({
          id: m.id,
          title: m.title,
          appid: typeof meta.steam_appid === "number" ? meta.steam_appid : null,
          itadId: typeof meta.itad_id === "string" && meta.itad_id ? meta.itad_id : null,
          meta,
        });
      }
    }

    const quotes = new Map<string, Quote>();

    // 1) IsThereAnyDeal: eksik kimlikleri ara (oyun sayfası açıldığında da kaydediliyor), sonra toplu fiyat.
    if (itadEnabled()) {
      let lookups = 0;
      for (const g of games) {
        if (g.itadId || g.meta.itad_id === "" || lookups >= LOOKUP_LIMIT) continue;
        lookups++;
        g.itadId = await itadLookup({ appid: g.appid, title: g.title });
        await mergeMetadata(db, g.id, { itad_id: g.itadId ?? "" }).catch((e) =>
          console.warn("ITAD kimliği kaydedilemedi:", g.title, e)
        );
        await pause(150);
      }
      const withItad = games.filter((g) => g.itadId);
      const prices = await itadPrices(withItad.map((g) => g.itadId!));
      for (const g of withItad) {
        const best = prices.get(g.itadId!)?.deals[0];
        if (!best) continue;
        quotes.set(g.id, {
          currency: best.currency,
          initial: best.regularCents,
          final: best.priceCents,
          cut: best.cut,
          shop: best.shop,
          url: best.url,
        });
      }
    }

    // 2) ITAD'de fiyatı olmayan Steam oyunları: Steam'in kendi fiyatı.
    const steamOnly = games.filter((g) => !quotes.has(g.id) && g.appid);
    for (let i = 0; i < steamOnly.length; i += STEAM_BATCH) {
      const part = steamOnly.slice(i, i + STEAM_BATCH);
      const res = await fetch(
        `https://store.steampowered.com/api/appdetails?appids=${part.map((g) => g.appid).join(",")}&cc=tr&filters=price_overview`,
      );
      if (!res.ok) {
        console.warn("Steam fiyat isteği başarısız:", res.status);
        continue;
      }
      const data = (await res.json()) as Record<string, { success: boolean; data?: unknown }>;
      for (const g of part) {
        const po = (data[String(g.appid)]?.data as { price_overview?: PriceOverview } | undefined)?.price_overview;
        if (!po) continue; // ücretsiz ya da satışta değil
        quotes.set(g.id, {
          currency: po.currency,
          initial: po.initial,
          final: po.final,
          cut: po.discount_percent,
          shop: "Steam",
          url: `https://store.steampowered.com/app/${g.appid}`,
        });
      }
      // Steam'i yormamak için gruplar arası kısa bekleme.
      await pause(1500);
    }

    // 3) Önceki fiyatla karşılaştır, kaydet, bildir.
    // deno-lint-ignore no-explicit-any
    const prevRows = await allRows<any>((from, to) => db.from("game_prices").select("*").order("media_id").range(from, to));
    const prev = new Map(prevRows.map((p) => [p.media_id as string, p]));
    const byId = new Map(games.map((g) => [g.id, g]));
    const upserts = [];
    const salesOf = new Map<string, Sale[]>();
    const now = new Date().toISOString();
    const langs = await localesOf(db, [...new Set([...watchers.values()].flat())]);
    for (const [mediaId, q] of quotes) {
      const g = byId.get(mediaId)!;
      const before = prev.get(mediaId);
      // Para birimi değiştiyse (ör. Steam → ITAD TL karşılığı) eski en düşük fiyat karşılaştırılamaz.
      const sameCurrency = before?.currency === q.currency;
      const lowest = Math.min(q.final, sameCurrency ? (before.lowest_cents as number) : q.final);
      const notify = shouldNotifySale(before, q.cut);
      upserts.push({
        media_id: mediaId,
        steam_appid: g.appid,
        currency: q.currency,
        initial_cents: q.initial,
        final_cents: q.final,
        discount_percent: q.cut,
        lowest_cents: lowest,
        shop: q.shop,
        url: q.url,
        updated_at: now,
        sale_cut: notify ? q.cut : (before?.sale_cut ?? null),
        sale_notified_at: notify ? now : (before?.sale_notified_at ?? null),
      });
      if (!notify) continue;
      const sale: Sale = {
        mediaId,
        title: g.title,
        shop: q.shop,
        cut: q.cut,
        final: q.final,
        currency: q.currency,
        // Kur oynaması "en düşük" sayılmasın: en az %1 daha ucuz.
        allTimeLow: sameCurrency && q.final < (before.lowest_cents as number) * 0.99,
      };
      for (const user of watchers.get(mediaId) ?? []) salesOf.set(user, [...(salesOf.get(user) ?? []), sale]);
    }
    const notes = [...salesOf].map(([user_id, sales]) => ({
      user_id,
      actor_id: null,
      kind: "release",
      ...saleNotice(sales, langs.get(user_id) ?? "tr"),
    }));
    for (let i = 0; i < upserts.length; i += 500) {
      const { error: upErr } = await db.from("game_prices").upsert(upserts.slice(i, i + 500));
      if (upErr) throw upErr;
    }
    for (let i = 0; i < notes.length; i += 500) {
      const { error: nErr } = await db.from("notifications").insert(notes.slice(i, i + 500));
      if (nErr) throw nErr;
    }
    if (notes.length > 0) await pokeSendPush(db);
    return json({ games: games.length, priced: upserts.length, notified: notes.length });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
}));
