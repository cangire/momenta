-- Bitirme tarihi kendi sütununda. Eskiden son güncelleme tarihi kullanılıyordu: 2023'te bitirilen filmin puanı bugün
-- değişince film bu yıl bitirilmiş görünüyordu ve tarih düzeltilemiyordu. Tekrar izleme / okuma da burada.
alter table user_library
  add column if not exists finished_on date check (finished_on >= '1900-01-01'),
  -- Daha önceki bitirişler, eskiden yeniye; tarihi bilinmeyen null.
  add column if not exists past_finishes date[] not null default '{}' check (cardinality(past_finishes) <= 100);

update user_library set finished_on = (least(updated_at, now()) at time zone 'Europe/Istanbul')::date
where status = 'completed' and finished_on is null and not (source = 'import' and updated_at = added_at);

-- Tarihi sunucu yazar: eski uygulama sürümleri, toplu ekleme ve Steam / Xbox eşitlemesi de doğru çalışır. Yalnızca
-- "bitirdim"e geçişte; sonradan puan ya da sahiplik değişince tarihe dokunulmaz.
create or replace function set_finished_on() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status <> 'completed' then
    new.finished_on := null;
  elsif new.finished_on is null and (tg_op = 'INSERT' or old.status <> 'completed')
        and coalesce(current_setting('momenta.finish_unknown', true), '') <> '1' then
    new.finished_on := (least(coalesce(new.updated_at, now()), now()) at time zone 'Europe/Istanbul')::date;
  end if;
  -- Gelecek tarih bugüne çekilir (en ileri saat dilimi UTC+14).
  if new.finished_on > (now() at time zone 'Pacific/Kiritimati')::date then
    new.finished_on := (now() at time zone 'Europe/Istanbul')::date;
  end if;
  return new;
end; $$;
revoke execute on function set_finished_on() from public, anon, authenticated;
drop trigger if exists user_library_finished_on on user_library;
create trigger user_library_finished_on before insert or update on user_library
  for each row execute function set_finished_on();

-- "Tekrar izledim / okudum": eldeki tarih geçmişe, bugün yeni bitiriş.
create or replace function finish_again(p_media uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update user_library
  set past_finishes = array_append(past_finishes, finished_on),
      finished_on = (now() at time zone 'Europe/Istanbul')::date,
      updated_at = now()
  where user_id = auth.uid() and media_id = p_media and status = 'completed';
  if not found then raise exception 'Bitirilmiş kayıt yok'; end if;
end; $$;
revoke execute on function finish_again(uuid) from public, anon;
grant execute on function finish_again(uuid) to authenticated;

create or replace function undo_finish_again(p_media uuid) returns void
language sql security invoker set search_path = public as $$
  update user_library
  set finished_on = past_finishes[cardinality(past_finishes)],
      past_finishes = past_finishes[1:cardinality(past_finishes) - 1]
  where user_id = auth.uid() and media_id = p_media and status = 'completed' and cardinality(past_finishes) > 0;
$$;
revoke execute on function undo_finish_again(uuid) from public, anon;
grant execute on function undo_finish_again(uuid) to authenticated;

-- library_dedup ile aynı anahtar: aynı içeriğin kayıtları (ör. Steam + Xbox) tek sayılır.
create or replace function library_key(p_type media_type, p_title text) returns text
language sql immutable set search_path = public as $$
  select p_type::text || ':' || lower(regexp_replace(p_title, '[^[:alnum:]]', '', 'g'));
$$;
revoke execute on function library_key(media_type, text) from public, anon;
grant execute on function library_key(media_type, text) to authenticated;

-- O yıl bitirilenler (tekrarlar dahil, içerik bir kez) ve o yılki son bitiriş günü.
create or replace function my_finishes_in(p_year int) returns table (k text, finished date)
language sql stable security invoker set search_path = public as $$
  select library_key(m.type, m.title), max(d)
  from user_library l
  join media_items m on m.id = l.media_id
  cross join lateral unnest(array_append(l.past_finishes, l.finished_on)) d
  where l.user_id = auth.uid() and extract(year from d) = p_year
  group by 1;
$$;
revoke execute on function my_finishes_in(int) from public, anon;
grant execute on function my_finishes_in(int) to authenticated;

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
  -- Tarihi bilinmeyen aktarma "bugün bitirildi" sayılmasın (set_finished_on tetikleyicisi).
  perform set_config('momenta.finish_unknown', '1', true);
  with rows as (
    select (x->>'media_id')::uuid as media_id,
           (x->>'status')::library_status as status,
           nullif(x->>'rating', '')::smallint as rating,
           case when x->>'status' = 'completed' and x->>'finished_on' ~ '^(19|20)\d\d-\d\d-\d\d$'
                     and pg_input_is_valid(x->>'finished_on', 'date')
                then least(((x->>'finished_on') || ' 12:00+00')::timestamptz, now() - interval '1 second') end as finished
    from jsonb_array_elements(p_items) x
  ), upserted as (
    insert into user_library (user_id, media_id, status, rating, source, updated_at, finished_on)
    select auth.uid(), media_id, status, rating, 'import', coalesce(finished, now()), finished::date from rows
    on conflict (user_id, media_id) do update
      set status = excluded.status,
          rating = coalesce(excluded.rating, user_library.rating),
          finished_on = coalesce(user_library.finished_on, excluded.finished_on),
          updated_at = case
            when excluded.updated_at < now() and user_library.source = 'import'
                 and user_library.updated_at = user_library.added_at
            then excluded.updated_at else user_library.updated_at end
    returning 1
  )
  select count(*)::int into n from upserted;
  perform set_config('momenta.finish_unknown', '', true);
  return n;
end; $fn$;
revoke execute on function import_library(jsonb) from public, anon;
grant execute on function import_library(jsonb) to authenticated;

-- Aşağıdaki iki fonksiyonda tek fark: yıl, bitirme tarihinden (my_finishes_in).
create or replace function my_year_summary(p_year int default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with y as (select coalesce(p_year, extract(year from now())::int) as yr),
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
        join my_finishes_in(coalesce(p_year, extract(year from now())::int)) f on f.k = library_key(lib.type, lib.title)
        group by type order by n desc
      ) t), '[]'::jsonb),
    'total', (select count(*) from lib)
  );
$$;
grant execute on function my_stats(int) to authenticated;

drop function if exists finish_date_unknown(uuid);
