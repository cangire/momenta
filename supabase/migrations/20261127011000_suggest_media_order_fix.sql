-- original_title NULL olunca "başlangıç eşleşmesi" NULL dönüp DESC sıralamada en üste çıkıyordu.
create or replace function suggest_media(q text, max_results int default 8)
returns table (id uuid, type media_type, title text, original_title text, year int, poster_url text)
language sql
stable
set search_path = public, extensions
as $$
  with needle as (select lower(trim(q)) as n)
  select m.id, m.type, m.title, m.original_title, m.year, m.poster_url
  from media_items m, needle
  where length(needle.n) >= 2
    and (lower(m.title) like '%' || needle.n || '%' or lower(coalesce(m.original_title, '')) like '%' || needle.n || '%')
  order by
    (lower(m.title) like needle.n || '%' or lower(coalesce(m.original_title, '')) like needle.n || '%') desc,
    coalesce((m.metadata->>'vote_count')::int, 0) desc
  limit least(max_results, 20);
$$;
