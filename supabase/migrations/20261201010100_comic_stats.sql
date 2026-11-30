-- İstatistikler: okunan çizgi roman sayısı toplamı (manga bölümü / novel cildi gibi).
create or replace function my_stats(p_year int default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with lib as (select * from library_dedup(auth.uid()))
  select jsonb_build_object(
    'by_type', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', type, 'completed', completed, 'in_progress', in_progress, 'planned', planned, 'avg_rating', avg_rating))
      from (
        select type,
               count(*) filter (where status = 'completed') as completed,
               count(*) filter (where status = 'in_progress') as in_progress,
               count(*) filter (where status = 'planned') as planned,
               round(avg(rating)::numeric, 1) as avg_rating
        from lib group by type order by count(*) desc
      ) t), '[]'::jsonb),
    'game_minutes', coalesce((select sum(playtime_minutes) from lib where type = 'game'), 0),
    'movie_minutes', coalesce((
      select sum((metadata->>'runtime_minutes')::int) from lib
      where type = 'movie' and status = 'completed' and metadata->>'runtime_minutes' ~ '^\d+$'), 0),
    'episodes', coalesce((
      select sum(progress_episode) from lib where type in ('tv', 'anime') and progress_episode > 0), 0),
    -- Manga ilerlemesi bölüm, novel ilerlemesi cilt olarak tutulur (progress_episode).
    'chapters', coalesce((
      select sum(progress_episode) from lib where type = 'manga' and progress_episode > 0), 0),
    'volumes', coalesce((
      select sum(progress_episode) from lib where type = 'novel' and progress_episode > 0), 0),
    'issues', coalesce((
      select sum(progress_episode) from lib where type = 'comic' and progress_episode > 0), 0),
    'top_genres', coalesce((
      select jsonb_agg(jsonb_build_object('genre', g, 'count', n))
      from (
        select g, count(*) as n from lib, unnest(genres) g
        where status = 'completed' or rating >= 7
        group by g order by n desc limit 8
      ) t), '[]'::jsonb),
    'ratings', coalesce((
      select jsonb_object_agg(rating, n) from (select rating, count(*) as n from lib where rating is not null group by rating) t
    ), '{}'::jsonb),
    'top_rated', coalesce((
      select jsonb_agg(jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url, 'rating', rating))
      from (select media_id, type, title, poster_url, rating from lib where rating is not null
            order by rating desc, updated_at desc limit 10) t), '[]'::jsonb),
    'year', coalesce((
      select jsonb_agg(jsonb_build_object('type', type, 'count', n))
      from (
        select type, count(*) as n from lib
        where status = 'completed'
          and extract(year from updated_at) = coalesce(p_year, extract(year from now())::int)
        group by type order by n desc
      ) t), '[]'::jsonb),
    'total', (select count(*) from lib)
  );
$$;
grant execute on function my_stats(int) to authenticated;
