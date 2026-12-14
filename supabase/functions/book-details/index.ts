// Kitaplarda eksik tür ve puan (pg_cron, her gece 08:25 TR): Open Library eser konularından tür, eser puanından puan.
// Yalnızca eksik alan yazılır. Her kitap 60 günde bir denenir; önce kütüphanelerde olanlar.
// Open Library tanıtıcı User-Agent ile saniyede birkaç isteğe izin veriyor: 2'li gruplar, aralıklı.

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";
import { getWorkEnrichment } from "../_shared/openlibrary.ts";

const BATCH = 80;
const PARALLEL = 2;
const GAP_MS = 700;

Deno.serve(
  withLang(async (req) => {
    const db = adminClient();
    const denied = await internalOnly(req, db);
    if (denied) return denied;

    const { data, error } = await db.rpc("books_needing_ol_info", { p_limit: BATCH });
    if (error) {
      console.error(error);
      return json({ error: error.message }, 500);
    }
    const rows = (data as { id: string; ol_work_id: string }[]) ?? [];
    let genres = 0;
    let ratings = 0;
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map(async (r) => {
          const info = await getWorkEnrichment(r.ol_work_id).catch(() => null);
          await db.rpc("set_book_ol_info", {
            p_id: r.id,
            p_genres: info?.genres ?? [],
            p_vote_average: info?.voteAverage ?? null,
            p_vote_count: info?.voteCount ?? 0,
          });
          if (info?.genres.length) genres++;
          if (info?.voteAverage) ratings++;
        }),
      );
      await new Promise((res) => setTimeout(res, GAP_MS));
    }
    return json({ checked: rows.length, genres, ratings });
  }),
);
