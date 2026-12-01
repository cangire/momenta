-- İstatistiklere izleme / okuma / oynama saatleri.
-- library_dedup sezonu da döndürür (dizide izlenen bölüm = önceki sezonlar + bu sezondaki bölüm).
drop function if exists library_dedup(uuid);
create function library_dedup(p_user uuid)
returns table (
  media_id uuid, type media_type, title text, poster_url text, genres text[], metadata jsonb,
  status library_status, rating smallint, owned boolean, playtime_minutes int, progress_episode int,
  updated_at timestamptz, progress_season int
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
           -- En ileri (sezon, bölüm) çifti.
           max(array[coalesce(progress_season, 1), coalesce(progress_episode, 0)]) as prog
    from rows group by k
  )
  select distinct on (r.k)
         r.media_id, r.type, r.title, r.poster_url, r.genres, r.metadata,
         (case g.rank when 4 then 'completed' when 3 then 'in_progress' when 2 then 'planned' else 'dropped' end)::library_status,
         g.rating, g.owned, nullif(g.playtime, 0), g.prog[2], r.updated_at, g.prog[1]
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

-- İzlenen / okunan birim: dizi-animede bölüm (sezonlar toplanır), mangada bölüm, novelde cilt, çizgi romanda sayı.
-- İlerleme girilmeden "bitti" denmişse toplam sayı kullanılır.
create or replace function progress_units(p_type media_type, p_status library_status, p_season int, p_episode int, p_meta jsonb)
returns int language sql immutable set search_path = public as $$
  select case
    when p_type in ('tv', 'anime') then
      case
        when coalesce(p_episode, 0) > 0 then
          coalesce((
            select sum(case when x ~ '^\d+$' then x::int else 0 end)
            from jsonb_array_elements_text(case when jsonb_typeof(p_meta->'season_episodes') = 'array'
                                                then p_meta->'season_episodes' else '[]'::jsonb end)
                 with ordinality e(x, i)
            where i < coalesce(p_season, 1)), 0)::int + p_episode
        when p_status = 'completed' and p_meta->>'episodes' ~ '^\d+$' then (p_meta->>'episodes')::int
        else 0
      end
    when p_type in ('manga', 'novel', 'comic') then
      case
        when coalesce(p_episode, 0) > 0 then p_episode
        when p_status = 'completed' then
          coalesce((select v::int from (select p_meta->>(case p_type when 'manga' then 'chapters' when 'novel' then 'volumes'
                                                     else 'issues' end) as v) q where v ~ '^\d+$'), 0)
        else 0
      end
    else 0
  end;
$$;

-- Tahmini süre (dakika). Bilinmeyen süreler için ortalama: film 110, dizi bölümü 45, anime bölümü 24 dk;
-- manga bölümü 6 dk, novel cildi 4 sa, çizgi roman sayısı 15 dk, kitap sayfası ~1,2 dk (300 sayfa varsayılan),
-- sesli kitap 10 sa. Oyunda Steam / Xbox oynama süresi.
create or replace function est_minutes(
  p_type media_type, p_status library_status, p_season int, p_episode int, p_playtime int, p_meta jsonb
) returns numeric language sql immutable set search_path = public as $$
  select case p_type
    when 'game' then coalesce(p_playtime, 0)
    when 'movie' then case when p_status = 'completed'
      then coalesce(case when p_meta->>'runtime_minutes' ~ '^\d+$' then (p_meta->>'runtime_minutes')::int end, 110) else 0 end
    when 'tv' then progress_units(p_type, p_status, p_season, p_episode, p_meta)
      * coalesce(case when p_meta->>'runtime_minutes' ~ '^\d+$' then nullif((p_meta->>'runtime_minutes')::int, 0) end, 45)
    when 'anime' then progress_units(p_type, p_status, p_season, p_episode, p_meta)
      * coalesce(case when p_meta->>'runtime_minutes' ~ '^\d+$' then nullif((p_meta->>'runtime_minutes')::int, 0) end, 24)
    when 'manga' then progress_units(p_type, p_status, p_season, p_episode, p_meta) * 6
    when 'novel' then progress_units(p_type, p_status, p_season, p_episode, p_meta) * 240
    when 'comic' then progress_units(p_type, p_status, p_season, p_episode, p_meta) * 15
    when 'book' then case when p_status = 'completed'
      then coalesce(case when p_meta->>'pages' ~ '^\d+$' then nullif((p_meta->>'pages')::int, 0) end, 300) * 1.2 else 0 end
    when 'audiobook' then case when p_status = 'completed'
      then coalesce(case when p_meta->>'runtime_minutes' ~ '^\d+$' then nullif((p_meta->>'runtime_minutes')::int, 0) end, 600) else 0 end
    else 0
  end;
$$;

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
        where status = 'completed'
          and extract(year from updated_at) = coalesce(p_year, extract(year from now())::int)
        group by type order by n desc
      ) t), '[]'::jsonb),
    'total', (select count(*) from lib)
  );
$$;
grant execute on function my_stats(int) to authenticated;
