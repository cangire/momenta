-- TMDB önbellek süresi (TMDB API şartları: bilgiler en fazla 6 ay saklanabilir).
-- 1) Her gün en eski TMDB kayıtları tazelenir (tmdb-refresh fonksiyonu, içerik detayını yeniden çeker).
-- 2) Tazelenemeyen ve 180 günü geçen kayıtlarda TMDB'den gelen ayrıntılar silinir; kimlik ve başlık kalır, içerik
--    açılınca TMDB'den yeniden çekilir.

-- TMDB verisinin yaşı: ayrıntının çekildiği an (yoksa satırın son güncellemesi).
create or replace function tmdb_data_age_at(m media_items) returns timestamptz
language sql stable as $$
  select coalesce(nullif(m.metadata->>'detail_fetched_at', '')::timestamptz, m.updated_at);
$$;

-- Tazelenecekler: 150 günü geçen TMDB içerikleri, en eskiden başlayarak.
create or replace function media_tmdb_stale(p_limit int default 200)
returns table (id uuid)
language sql stable security definer set search_path = public as $$
  select m.id from media_items m
  where m.metadata ? 'tmdb_id' and tmdb_data_age_at(m) < now() - interval '150 days'
  order by tmdb_data_age_at(m)
  limit least(greatest(p_limit, 1), 1000);
$$;
revoke all on function media_tmdb_stale(int) from public, anon, authenticated;
grant execute on function media_tmdb_stale(int) to service_role;

-- 180 günü geçenlerde TMDB ayrıntılarını sil (özet, slogan, arka plan, oyuncular, sezonlar, puan, videolar, İngilizce
-- katman…). Kimlikler (tmdb_id vb.) ve satırın başlığı / yılı kalır; detail_fetched_at silinince içerik açıldığında
-- TMDB'den yeniden çekilir.
create or replace function tmdb_purge_stale() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update media_items m
  set metadata = m.metadata - array[
        'overview', 'tagline', 'backdrop_url', 'cast', 'cast_kind', 'people', 'runtime_minutes', 'seasons',
        'season_episodes', 'episodes', 'vote_average', 'trailers', 'videos', 'scene_videos', 'en', 'keywords',
        'collection', 'detail_fetched_at', 'detail_version'
      ]
  where m.metadata ? 'tmdb_id' and tmdb_data_age_at(m) < now() - interval '180 days'
    and (m.metadata ? 'overview' or m.metadata ? 'cast' or m.metadata ? 'en' or m.metadata ? 'detail_fetched_at');
  get diagnostics n = row_count;
  -- İngilizce katman ayrı tazelenir (metadata.en.fetched_at): 180 günü geçen katman silinir, media-en-fill yeniden doldurur.
  update media_items m set metadata = m.metadata - 'en'
  where m.metadata ? 'tmdb_id' and m.metadata ? 'en'
    and coalesce(nullif(m.metadata->'en'->>'fetched_at', '')::timestamptz, m.updated_at) < now() - interval '180 days';
  return n;
end; $$;
revoke all on function tmdb_purge_stale() from public, anon, authenticated;

select cron.schedule('tmdb-refresh', '20 4 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/tmdb-refresh',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 300000
  );
$$);
select cron.schedule('tmdb-purge-stale', '40 5 * * *', $$ select tmdb_purge_stale(); $$);
