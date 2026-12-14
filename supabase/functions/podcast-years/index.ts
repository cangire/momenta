// Podcast başlangıç yılı (pg_cron, her gece 07:45 TR): yılı olmayan podcastlerin RSS akışından en eski bölümün yılı.
// Akış yalnızca son bölümleri veriyorsa yıl yazılmaz (podcastStartYear). Her podcast 30 günde bir denenir.

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";
import { podcastStartYear } from "../_shared/itunes.ts";

const BATCH = 60;
const PARALLEL = 4;

Deno.serve(
  withLang(async (req) => {
    const db = adminClient();
    const denied = await internalOnly(req, db);
    if (denied) return denied;

    const { data, error } = await db.rpc("podcasts_missing_year", { p_limit: BATCH });
    if (error) {
      console.error(error);
      return json({ error: error.message }, 500);
    }
    const rows = (data as { id: string; feed_url: string; episode_count: number | null }[]) ?? [];
    let found = 0;
    let unknown = 0;
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map(async (r) => {
          let year: number | null = null;
          try {
            const res = await fetch(r.feed_url, { signal: AbortSignal.timeout(8000) });
            if (res.ok) year = podcastStartYear(await res.text(), r.episode_count);
          } catch {
            // Akış kapalı / yavaş: 30 gün sonra yeniden denenir.
          }
          await db.rpc("set_podcast_year", { p_id: r.id, p_year: year });
          if (year) found++;
          else unknown++;
        }),
      );
    }
    return json({ checked: rows.length, found, unknown });
  }),
);
