// TMDB önbellek süresi (pg_cron, günde bir): 150 günü geçen TMDB içeriklerini en eskiden başlayarak tazeler.
// Tazeleme, içerik detayı fonksiyonunun kendisiyle yapılır (aynı kurallar, aynı kayıt). TMDB şartları bilgilerin en
// fazla 6 ay saklanmasına izin veriyor; tazelenemeyenlerin ayrıntılarını tmdb_purge_stale() 180. günde siler.
import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";

const BATCH = 200;
const PARALLEL = 4;
const BUDGET_MS = 240_000;

Deno.serve(
  withLang(async (req) => {
    const db = adminClient();
    const denied = await internalOnly(req, db);
    if (denied) return denied;

    const { data, error } = await db.rpc("media_tmdb_stale", { p_limit: BATCH });
    if (error) {
      console.error(error);
      return json({ error: error.message }, 500);
    }
    const ids = ((data as { id: string }[]) ?? []).map((r) => r.id);
    const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/media-detail`;
    // İçerik detayı oturum ister; sunucu işi gizli başlıkla geçer.
    const { data: internal } = await db.rpc("internal_headers");
    const started = Date.now();
    let done = 0;
    let failed = 0;
    for (let i = 0; i < ids.length && Date.now() - started < BUDGET_MS; i += PARALLEL) {
      await Promise.all(
        ids.slice(i, i + PARALLEL).map(async (id) => {
          try {
            const res = await fetch(url, {
              method: "POST",
              headers: { ...(internal as Record<string, string>), "Content-Type": "application/json" },
              body: JSON.stringify({ id }),
              signal: AbortSignal.timeout(30_000),
            });
            if (res.ok) done++;
            else failed++;
            await res.body?.cancel();
          } catch {
            failed++;
          }
        }),
      );
    }
    console.log(`tmdb-refresh: ${ids.length} eski, ${done} tazelendi, ${failed} başarısız`);
    return json({ stale: ids.length, refreshed: done, failed });
  }),
);
