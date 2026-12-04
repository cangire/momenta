-- YouTube verisinin yaşı (YouTube API Services Developer Policies: API'den alınan veri en fazla 30 gün saklanır,
-- sonra yenilenir ya da silinir).
-- 1) Her gün 25 günü geçen kanal / oynatma listesi kayıtları yenilenir (youtube-refresh fonksiyonu).
-- 2) Yenilenemeyen (YouTube'da silinmiş, kota bitmiş) ve 30 günü geçen kayıtlarda YouTube'dan gelen ayrıntılar
--    silinir; kimlik ve başlık kalır (kullanıcının kütüphanesinde ne olduğu görünsün), kayıt açılınca yeniden çekilir.
-- 3) Sahne araması önbelleği (metadata.scene_videos) 30 günü geçince, YouTube arama önbelleği (home_cache yt_search:*)
--    2 günü geçince silinir.

create or replace function youtube_data_age_at(m media_items) returns timestamptz
language sql stable as $$
  select coalesce(nullif(m.metadata->>'yt_fetched_at', '')::timestamptz, m.updated_at);
$$;

create or replace function media_youtube_stale(p_limit int default 500)
returns table (id uuid, channel_id text, playlist_id text)
language sql stable security definer set search_path = public as $$
  select m.id,
    case when m.metadata->>'yt_kind' = 'channel' then m.metadata->>'yt_channel_id' end,
    case when m.metadata->>'yt_kind' = 'playlist' then m.metadata->>'yt_playlist_id' end
  from media_items m
  where m.type = 'youtube' and youtube_data_age_at(m) < now() - interval '25 days'
  order by youtube_data_age_at(m)
  limit least(greatest(p_limit, 1), 1000);
$$;
revoke all on function media_youtube_stale(int) from public, anon, authenticated;
grant execute on function media_youtube_stale(int) to service_role;

create or replace function youtube_purge_stale() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update media_items m
  set poster_url = null,
      metadata = m.metadata - array['overview', 'subscribers', 'video_count', 'item_count', 'channel_title', 'vote_count']
        || '{"yt_unavailable": true}'::jsonb
  where m.type = 'youtube' and youtube_data_age_at(m) < now() - interval '30 days'
    and not coalesce((m.metadata->>'yt_unavailable')::boolean, false);
  get diagnostics n = row_count;

  update media_items m set metadata = m.metadata - 'scene_videos'
  where m.metadata ? 'scene_videos'
    and coalesce(nullif(m.metadata->'scene_videos'->>'at', '')::timestamptz, m.updated_at) < now() - interval '30 days';

  delete from home_cache where key like 'yt\_search:%' and updated_at < now() - interval '2 days';
  return n;
end; $$;
revoke all on function youtube_purge_stale() from public, anon, authenticated;

select cron.schedule('youtube-refresh', '30 4 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/youtube-refresh',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
select cron.schedule('youtube-purge-stale', '50 5 * * *', $$ select youtube_purge_stale(); $$);
