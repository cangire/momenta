-- TMDB verisi en çok 6 ay saklanır: yayınlanan son bölüm bilgisi (metadata.aired, "Güncele gel") de silinenlere eklendi.
create or replace function tmdb_purge_stale() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update media_items m
  set metadata = m.metadata - array[
        'overview', 'tagline', 'backdrop_url', 'cast', 'cast_kind', 'people', 'runtime_minutes', 'seasons',
        'season_episodes', 'aired', 'episodes', 'vote_average', 'trailers', 'videos', 'scene_videos', 'en', 'keywords',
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
