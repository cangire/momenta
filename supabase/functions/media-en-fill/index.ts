// İngilizce katmanı doldurma (pg_cron, 10 dakikada bir): TMDB içeriklerinden metadata.en'i olmayanlar için İngilizce
// ad, kapak, özet ve slogan alınır. Kütüphanelerde olan içerikler önce. İngilizce arayüzde kütüphane, akış, liste gibi
// veritabanından gelen ekranlar bu katmanı gösterir (loc_title / loc_poster).

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";
import { tmdbLocalized } from "../_shared/tmdb.ts";

const BATCH = 150;
const PARALLEL = 8;

Deno.serve(
  withLang(async (req) => {
    const db = adminClient();
    const denied = await internalOnly(req, db);
    if (denied) return denied;

    const { data, error } = await db.rpc("media_missing_en", { p_limit: BATCH });
    if (error) {
      console.error(error);
      return json({ error: error.message }, 500);
    }
    const rows = (data as { id: string; tmdb_type: string; tmdb_id: number }[]) ?? [];
    let done = 0;
    let failed = 0;
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map(async (r) => {
          try {
            const loc = await tmdbLocalized(r.tmdb_type as "movie" | "tv", r.tmdb_id);
            const { error: upErr } = await db.rpc("set_media_en", {
              p_id: r.id,
              p_en: { ...loc, fetched_at: new Date().toISOString() },
            });
            if (upErr) throw upErr;
            done++;
          } catch (e) {
            failed++;
            // TMDB'de artık olmayan içerik bir daha denenmesin.
            if (String(e).includes("404")) {
              await db.rpc("set_media_en", { p_id: r.id, p_en: { fetched_at: new Date().toISOString(), missing: true } });
            }
          }
        }),
      );
    }
    // Eski içerikler bitti (bu turda tam parti yoktu): saatte bire geç; yalnızca yeni eklenenler kalıyor.
    if (rows.length < BATCH) {
      const { error: schedErr } = await db.rpc("set_media_en_fill_schedule", { p_schedule: "0 * * * *" });
      if (schedErr) console.warn("Zamanlama değiştirilemedi:", schedErr.message);
    }
    console.log(`İngilizce katman: ${done} eklendi, ${failed} alınamadı, ${rows.length} denendi`);
    return json({ done, failed, tried: rows.length });
  }),
);
