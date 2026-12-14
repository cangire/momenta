-- Kitap araması dil filtresi (isOffLanguage) katalogdan yapılan yedek aramada da çalışsın diye eski kitap
-- kayıtlarına baskı dilleri ve baskı sayısı yazılır. Gece işi book-details doldurur; yeni kayıtlar aramadan
-- zaten bu alanlarla gelir.

create or replace function books_needing_languages(p_limit int)
returns table (id uuid, ol_work_id text)
language sql stable security definer set search_path = public as $$
  select m.id, m.metadata->>'ol_work_id'
  from media_items m
  where m.type = 'book'
    and m.metadata->>'ol_work_id' is not null
    and m.metadata->'languages' is null
  order by m.updated_at desc
  limit p_limit;
$$;
revoke execute on function books_needing_languages(int) from public, anon, authenticated;
grant execute on function books_needing_languages(int) to service_role;

-- p_items: [{ "id": uuid, "languages": ["tur", …], "edition_count": n }]. Eser Open Library'de bulunamazsa
-- boş dil dizisi yazılır (filtre dili bilinmeyen kaydı elemez) ve kayıt bir daha denenmez.
create or replace function set_book_languages(p_items jsonb)
returns int
language sql security definer set search_path = public as $$
  with upd as (
    update media_items m
    set metadata = m.metadata || jsonb_build_object(
      'languages', coalesce(i->'languages', '[]'::jsonb),
      'edition_count', coalesce((i->>'edition_count')::int, 0)
    )
    from jsonb_array_elements(p_items) i
    where m.id = (i->>'id')::uuid and m.type = 'book'
    returning 1
  )
  select count(*)::int from upd;
$$;
revoke execute on function set_book_languages(jsonb) from public, anon, authenticated;
grant execute on function set_book_languages(jsonb) to service_role;
