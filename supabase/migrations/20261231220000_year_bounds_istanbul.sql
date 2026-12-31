-- Yıl sınırı her yerde Türkiye saati: yıl özetindeki yorum ve liste sayıları ile yılın beğenilen listeleri. Eskiden
-- UTC'ydi; 1 Ocak 00:00-03:00 arasında (Türkiye) eklenenler önceki yılda görünüyordu. Tek fark bu;
-- my_year_summary'nin gerisi 20261231210000, my_liked_lists'inki 20261226240000 ile aynı.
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
                where r.user_id = auth.uid() and extract(year from r.created_at at time zone 'Europe/Istanbul') = (select yr from y)),
    'lists', (select count(*) from lists li
              where li.user_id = auth.uid() and extract(year from li.created_at at time zone 'Europe/Istanbul') = (select yr from y))
  );
$$;
revoke execute on function my_year_summary(int) from public, anon;
grant execute on function my_year_summary(int) to authenticated;

create or replace function my_liked_lists(p_year int)
returns table (id uuid, title text, owner text, rating int, item_count int, covers text[])
language sql stable security definer set search_path = public as $$
  with mine as (
    select list_id, max(rating) as rating, max(at) as at from (
      select k.list_id, null::int as rating, k.created_at as at from list_likes k where k.user_id = auth.uid()
      union all
      select r.list_id, r.rating::int, r.created_at from list_ratings r where r.user_id = auth.uid() and r.rating >= 7
    ) x
    where at >= make_timestamptz(p_year, 1, 1, 0, 0, 0, 'Europe/Istanbul') and at < make_timestamptz(p_year + 1, 1, 1, 0, 0, 0, 'Europe/Istanbul')
    group by list_id
  )
  select l.id, l.title, coalesce(p.display_name, p.username), m.rating,
         (select count(*)::int from list_items i where i.list_id = l.id),
         case when l.cover_url is not null then array[l.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(mi.poster_url, mi.metadata) as poster_url, i.position from list_items i join media_items mi on mi.id = i.media_id
           where i.list_id = l.id and loc_poster(mi.poster_url, mi.metadata) is not null order by i.position limit 4) c), '{}') end
  from mine m
  join lists l on l.id = m.list_id and l.user_id <> auth.uid()
  join profiles p on p.id = l.user_id
  where can_see_list(l.id)
  order by m.rating desc nulls last, m.at desc
  limit 5;
$$;
revoke execute on function my_liked_lists(int) from public, anon;
grant execute on function my_liked_lists(int) to authenticated;
