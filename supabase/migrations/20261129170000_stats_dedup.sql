-- İstatistiklerde tekrarlar bir kez sayılsın: aynı tür + aynı başlık (noktalama / büyük harf fark etmez) tek kayıt.
-- Uygulamadaki kütüphane birleştirmesiyle aynı kural: en ileri durum, en yüksek puan, sahiplik, toplam oynama süresi.
create or replace function library_dedup(p_user uuid)
returns table (
  media_id uuid, type media_type, title text, poster_url text, genres text[], metadata jsonb,
  status library_status, rating smallint, owned boolean, playtime_minutes int, progress_episode int,
  updated_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  with rows as (
    select l.*, m.type, m.title, m.poster_url, m.genres, m.metadata,
           m.type::text || ':' || lower(regexp_replace(m.title, '[^[:alnum:]]', '', 'g')) as k,
           case l.status when 'completed' then 4 when 'in_progress' then 3 when 'planned' then 2 else 1 end as rank
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = p_user
  ),
  merged as (
    select k,
           max(rank) as rank,
           max(rating) as rating,
           bool_or(owned) as owned,
           sum(coalesce(playtime_minutes, 0))::int as playtime,
           max(progress_episode) as progress_episode
    from rows group by k
  )
  select distinct on (r.k)
         r.media_id, r.type, r.title, r.poster_url, r.genres, r.metadata,
         (case g.rank when 4 then 'completed' when 3 then 'in_progress' when 2 then 'planned' else 'dropped' end)::library_status,
         g.rating, g.owned, nullif(g.playtime, 0), g.progress_episode::int, r.updated_at
  from rows r join merged g on g.k = r.k
  order by r.k, r.updated_at desc;
$$;
grant execute on function library_dedup(uuid) to anon, authenticated;

create or replace function library_stats(p_user_id uuid)
returns table (type media_type, status library_status, owned boolean, items bigint, playtime_minutes bigint)
language sql stable set search_path = public as $$
  select type, status, owned, count(*), coalesce(sum(playtime_minutes), 0)
  from library_dedup(p_user_id)
  group by type, status, owned;
$$;
grant execute on function library_stats(uuid) to anon, authenticated;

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
