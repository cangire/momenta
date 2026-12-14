// Steam inceleme özeti (pg_cron, her gece 08:10 TR): Steam kimliği olan oyunların olumlu inceleme oranı.
// Önce hiç denenmemiş, sonra kütüphanelerde olan oyunlar; her oyun 30 günde bir yenilenir.
// Türü ya da yılı eksik oyunlarda mağaza detayından (Türkçe tür, çıkış yılı) yalnızca eksik alan doldurulur.
// Mağaza uç noktası belgesiz: istekler sıralı ve aralıklı, gecede en çok INFO_MAX.

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";
import { getSteamReviews, getSteamStoreDetail, pickSteamBatch, type SteamReviews } from "../_shared/steam.ts";

const BATCH = 200;
const PARALLEL = 6;
const INFO_MAX = 80;
const INFO_GAP_MS = 400;

Deno.serve(
  withLang(async (req) => {
    const db = adminClient();
    const denied = await internalOnly(req, db);
    if (denied) return denied;

    const { data, error } = await db.rpc("games_needing_steam_reviews", { p_limit: BATCH });
    if (error) {
      console.error(error);
      return json({ error: error.message }, 500);
    }
    const rows = pickSteamBatch((data as { id: string; steam_appid: number; needs_info: boolean }[]) ?? [], INFO_MAX);
    let found = 0;
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map(async (r) => {
          let reviews: SteamReviews | null = null;
          try {
            reviews = await getSteamReviews(r.steam_appid);
          } catch {
            // Steam yavaş / kapalı: 30 gün sonra yeniden denenir.
          }
          await db.rpc("set_steam_reviews", { p_id: r.id, p_reviews: reviews });
          if (reviews) found++;
        }),
      );
    }

    let filled = 0;
    for (const r of rows.filter((x) => x.needs_info)) {
      try {
        const store = await getSteamStoreDetail(r.steam_appid);
        if (store && (store.genres.length || store.year)) {
          await db.rpc("set_game_store_info", { p_id: r.id, p_genres: store.genres, p_year: store.year });
          filled++;
        }
      } catch {
        // Mağaza yanıt vermedi: oyun sayfası açılınca ya da 30 gün sonra yeniden denenir.
      }
      await new Promise((res) => setTimeout(res, INFO_GAP_MS));
    }
    return json({ checked: rows.length, found, filled });
  }),
);
