-- Yıl verilmezse Türkiye'nin yılı. Eskiden UTC yılıydı: 1 Ocak 00:00-03:00 arasında (Türkiye) bitirme tarihi yeni yıla,
-- varsayılan yıl eskisine düşüyordu. İki fonksiyonda tek fark bu; gerisi 20261226260000_finished_on ile aynı.
create or replace function my_year_summary(p_year int default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with y as (select coalesce(p_year, extract(year from now() at time zone 'Europe/Istanbul')::int) as yr),
  done as (
    select l.*, f.finished, est_minutes(l.type, l.status, l.progress_season, l.progress_episode, l.playtime_minutes, l.metadata) as m
    from library_dedup(auth.uid()) l
    join my_finishes_in((select yr from y)) f on f.k = library_key(l.type, l.title)
  )
  select jsonb_build_object(
    'year', (select yr from y),
    'total', (select count(*) from done),
    'minutes', coalesce((select round(sum(m))::int from done), 0),
    'avg_rating', (select round(avg(rating)::numeric, 1) from done where rating is not null),
    'by_type', coalesce((
      select jsonb_agg(jsonb_build_object('type', type, 'count', n, 'minutes', mm) order by n desc)
      from (select type, count(*) as n, round(sum(m))::int as mm from done group by type) t), '[]'::jsonb),
    'top_genres', coalesce((
      select jsonb_agg(jsonb_build_object('genre', g, 'count', n) order by n desc)
      from (select g, count(*) as n from done, unnest(genres) g group by g order by n desc limit 5) t), '[]'::jsonb),
    'top_rated', coalesce((
      select jsonb_agg(jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url,
                                          'rating', rating) order by rating desc, finished desc)
      from (select media_id, type, title, poster_url, rating, finished from done where rating is not null
            order by rating desc, finished desc limit 5) t), '[]'::jsonb),
    'months', (
      select jsonb_agg(coalesce(c.n, 0) order by mo)
      from generate_series(1, 12) mo
      left join (select extract(month from finished)::int as mo, count(*) as n from done group by 1) c using (mo)),
    'first', (
      select jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url, 'at', finished + time '12:00')
      from done order by finished asc, updated_at asc limit 1),
    'last', (
      select jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url, 'at', finished + time '12:00')
      from done order by finished desc, updated_at desc limit 1),
    'reviews', (select count(*) from reviews r
                where r.user_id = auth.uid() and extract(year from r.created_at) = (select yr from y)),
    'lists', (select count(*) from lists li
              where li.user_id = auth.uid() and extract(year from li.created_at) = (select yr from y))
  );
$$;
revoke execute on function my_year_summary(int) from public, anon;
grant execute on function my_year_summary(int) to authenticated;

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
    -- İzlenen bölüm: önceki sezonların bölümleri + bu sezondaki bölüm (eskiden yalnızca sezon içi sayı).
    'episodes', coalesce((
      select sum(progress_units(type, status, progress_season, progress_episode, metadata))
      from lib where type in ('tv', 'anime')), 0),
    -- Tahmini süre (dakika), türe göre: izleme / okuma / oynama saatleri.
    'minutes', coalesce((
      select jsonb_object_agg(type, m) from (
        select type, sum(est_minutes(type, status, progress_season, progress_episode, playtime_minutes, metadata))::int as m
        from lib group by type
      ) t where m > 0), '{}'::jsonb),
    -- Eser bazında süre: "şu dizi şu kadar, şu oyun şu kadar" (en çok zaman ayrılanlar).
    'top_time', coalesce((
      select jsonb_agg(jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url,
                                          'minutes', m, 'units', u) order by m desc)
      from (
        select media_id, type, title, poster_url,
               est_minutes(type, status, progress_season, progress_episode, playtime_minutes, metadata)::int as m,
               progress_units(type, status, progress_season, progress_episode, metadata) as u
        from lib
        order by 5 desc
        limit 60
      ) t where m >= 30), '[]'::jsonb),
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
        join my_finishes_in(coalesce(p_year, extract(year from now() at time zone 'Europe/Istanbul')::int)) f on f.k = library_key(lib.type, lib.title)
        group by type order by n desc
      ) t), '[]'::jsonb),
    'total', (select count(*) from lib)
  );
$$;
grant execute on function my_stats(int) to authenticated;
