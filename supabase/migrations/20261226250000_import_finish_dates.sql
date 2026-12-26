-- İçe aktarılanlar ve ilk girişte seçilen "sevdiklerim" yıl özetinde bu yıl bitirilmiş görünüyordu: özet, son
-- güncelleme tarihine bakıyor ve aktarma o tarihi "şimdi" yazıyordu.
-- * Dosyada bitirme tarihi varsa (Netflix, Letterboxd günlüğü, IMDb, Goodreads…) kayıt o tarihle eklenir.
-- * Tarih yoksa kayıt hiçbir yılın özetine girmez; kütüphanede ve toplamlarda kalır.

-- Tarihi bilinmeyen aktarma: eklendiğinden beri dokunulmamış (updated_at = added_at) "import" kaydı.
create or replace function finish_date_unknown(p_media uuid) returns boolean
language sql stable security invoker set search_path = public as $$
  select exists (
    select 1 from user_library
    where user_id = auth.uid() and media_id = p_media and source = 'import' and updated_at = added_at
  );
$$;
revoke execute on function finish_date_unknown(uuid) from public, anon;
grant execute on function finish_date_unknown(uuid) to authenticated;

-- `finished_on` ("2024-05-31") isteğe bağlı; eski uygulama sürümleri göndermez. Var olan kaydın kaynağı ve tarihi
-- korunur, yalnızca tarihi bilinmeyen eski aktarma aynı dosya yeniden aktarılınca tarihine kavuşur.
create or replace function import_library(p_items jsonb)
returns int
language plpgsql
security invoker
set search_path = public
as $fn$
declare n int;
begin
  if jsonb_array_length(p_items) > 1000 then
    raise exception 'Tek seferde en fazla 1000 içerik aktarılabilir';
  end if;
  with rows as (
    select (x->>'media_id')::uuid as media_id,
           (x->>'status')::library_status as status,
           nullif(x->>'rating', '')::smallint as rating,
           case when x->>'status' = 'completed' and x->>'finished_on' ~ '^(19|20)\d\d-\d\d-\d\d$'
                     and pg_input_is_valid(x->>'finished_on', 'date')
                then least(((x->>'finished_on') || ' 12:00+00')::timestamptz, now() - interval '1 second') end as finished
    from jsonb_array_elements(p_items) x
  ), upserted as (
    insert into user_library (user_id, media_id, status, rating, source, updated_at)
    select auth.uid(), media_id, status, rating, 'import', coalesce(finished, now()) from rows
    on conflict (user_id, media_id) do update
      set status = excluded.status,
          rating = coalesce(excluded.rating, user_library.rating),
          updated_at = case
            when excluded.updated_at < now() and user_library.source = 'import'
                 and user_library.updated_at = user_library.added_at
            then excluded.updated_at else user_library.updated_at end
    returning 1
  )
  select count(*)::int into n from upserted;
  return n;
end; $fn$;
revoke execute on function import_library(jsonb) from public, anon;
grant execute on function import_library(jsonb) to authenticated;

-- Aşağıdaki iki fonksiyonda tek fark: finish_date_unknown süzgeci.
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
      and not finish_date_unknown(l.media_id)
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
          and not finish_date_unknown(media_id)
        group by type order by n desc
      ) t), '[]'::jsonb),
    'total', (select count(*) from lib)
  );
$$;
grant execute on function my_stats(int) to authenticated;
