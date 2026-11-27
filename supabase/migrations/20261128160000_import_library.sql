-- Toplu içe aktarma (Spotify, YouTube Music, Netflix, Letterboxd…): yeni kayıtlar source = 'import'
-- ile eklenir; kütüphanede zaten olanların yalnızca durumu ve (verildiyse) puanı güncellenir.
-- Kaynak (steam / manual) ve updated_at korunur: Akış'a "yeni hareket" olarak düşmez, Steam eşlemesi bozulmaz.
create or replace function import_library(p_items jsonb)
returns int
language sql
security invoker
set search_path = public
as $$
  with rows as (
    select (x->>'media_id')::uuid as media_id,
           (x->>'status')::library_status as status,
           nullif(x->>'rating', '')::smallint as rating
    from jsonb_array_elements(p_items) x
  ), upserted as (
    insert into user_library (user_id, media_id, status, rating, source, updated_at)
    select auth.uid(), media_id, status, rating, 'import', now() from rows
    on conflict (user_id, media_id) do update
      set status = excluded.status,
          rating = coalesce(excluded.rating, user_library.rating)
    returning 1
  )
  select count(*)::int from upserted;
$$;
grant execute on function import_library(jsonb) to authenticated;
