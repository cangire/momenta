// Steam inceleme özeti (pg_cron, her gece 08:10 TR): Steam kimliği olan oyunların olumlu inceleme oranı.
// Önce hiç denenmemiş, sonra kütüphanelerde olan oyunlar; her oyun 30 günde bir yenilenir.

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";
import { getSteamReviews, type SteamReviews } from "../_shared/steam.ts";

const BATCH = 200;
const PARALLEL = 6;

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
    const rows = (data as { id: string; steam_appid: number }[]) ?? [];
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
    return json({ checked: rows.length, found });
  }),
);
