// YouTube verisinin yaşı (pg_cron, günde bir). YouTube API Developer Policies: API'den alınan veri 30 günde bir
// yenilenmeli ya da silinmeli. Kütüphaneye eklenen kanal / oynatma listesi kayıtlarından 25 günü geçenler toplu
// yenilenir (channels.list / playlists.list, 50'lik istek 1 birim). YouTube'da artık bulunamayanların ayrıntılarını
// youtube_purge_stale() 30. günde siler.
import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { channelItem, getChannels, getPlaylists, playlistItem, youtubeEnabled } from "../_shared/youtube.ts";

const BATCH = 500;
const CHUNK = 50;

Deno.serve(async (req) => {
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;
  if (!youtubeEnabled()) return json({ skipped: "no key" });

  const { data, error } = await db.rpc("media_youtube_stale", { p_limit: BATCH });
  if (error) {
    console.error(error);
    return json({ error: error.message }, 500);
  }
  const rows = (data as { id: string; channel_id: string | null; playlist_id: string | null }[]) ?? [];
  // Kanal satırında channel_id, oynatma listesi satırında playlist_id dolu (media_youtube_stale).
  const channels = [...new Set(rows.map((r) => r.channel_id).filter((x): x is string => !!x))];
  const playlists = [...new Set(rows.map((r) => r.playlist_id).filter((x): x is string => !!x))];

  let refreshed = 0;
  let failed = 0;
  const save = async (items: ReturnType<typeof channelItem>[]) => {
    if (!items.length) return;
    const { error: e } = await db.rpc("upsert_media_batch", { p_source: "youtube", p_items: items });
    if (e) {
      console.error(e);
      failed += items.length;
    } else refreshed += items.length;
  };
  for (let i = 0; i < channels.length; i += CHUNK) {
    try {
      await save((await getChannels(channels.slice(i, i + CHUNK))).map(channelItem));
    } catch (e) {
      console.warn("youtube-refresh kanallar:", String(e).slice(0, 160));
      failed += Math.min(CHUNK, channels.length - i);
    }
  }
  for (let i = 0; i < playlists.length; i += CHUNK) {
    try {
      await save((await getPlaylists(playlists.slice(i, i + CHUNK))).map(playlistItem));
    } catch (e) {
      console.warn("youtube-refresh listeler:", String(e).slice(0, 160));
      failed += Math.min(CHUNK, playlists.length - i);
    }
  }
  console.log(`youtube-refresh: ${rows.length} eski, ${refreshed} yenilendi, ${failed} başarısız`);
  return json({ stale: rows.length, refreshed, failed });
});
