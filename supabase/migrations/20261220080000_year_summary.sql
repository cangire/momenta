-- Yıl özeti ("2026'n"): kullanıcının o yıl bitirdikleri, tahmini süre, sevdiği türler, en yüksek puanlıları, en
-- yoğun ayı, yılın ilk ve son bitirdiği, yazdığı yorum / oluşturduğu liste sayısı. İstatistiklerle aynı kural: tekrarlar
-- bir kez (library_dedup), "o yıl bitirdi" = durum bitti ve son güncelleme o yıl içinde. Yalnızca kendi verisi
-- (security invoker, auth.uid()).
create or replace function my_year_summary(p_year int default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with y as (select coalesce(p_year, extract(year from now())::int) as yr),
  done as (
    select l.*, est_minutes(l.type, l.status, l.progress_season, l.progress_episode, l.playtime_minutes, l.metadata) as m
    from library_dedup(auth.uid()) l
    where l.status = 'completed' and extract(year from l.updated_at) = (select yr from y)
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
                                          'rating', rating) order by rating desc, updated_at desc)
      from (select media_id, type, title, poster_url, rating, updated_at from done where rating is not null
            order by rating desc, updated_at desc limit 5) t), '[]'::jsonb),
    'months', (
      select jsonb_agg(coalesce(c.n, 0) order by mo)
      from generate_series(1, 12) mo
      left join (select extract(month from updated_at)::int as mo, count(*) as n from done group by 1) c using (mo)),
    'first', (
      select jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url, 'at', updated_at)
      from done order by updated_at asc limit 1),
    'last', (
      select jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url, 'at', updated_at)
      from done order by updated_at desc limit 1),
    'reviews', (select count(*) from reviews r
                where r.user_id = auth.uid() and extract(year from r.created_at) = (select yr from y)),
    'lists', (select count(*) from lists li
              where li.user_id = auth.uid() and extract(year from li.created_at) = (select yr from y))
  );
$$;
revoke execute on function my_year_summary(int) from public, anon;
grant execute on function my_year_summary(int) to authenticated;
