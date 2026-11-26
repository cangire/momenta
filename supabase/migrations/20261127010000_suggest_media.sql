-- Arama tamamlayıcısı: yazarken katalogdan hızlı öneriler ("yüzük" → Yüzüklerin Efendisi).
create extension if not exists pg_trgm with schema extensions;

create index if not exists media_items_title_trgm
  on media_items using gin (lower(title) extensions.gin_trgm_ops);
create index if not exists media_items_original_title_trgm
  on media_items using gin (lower(original_title) extensions.gin_trgm_ops);

-- Başlığı ya da ikinci adı (Türkçe ad / orijinal ad / yazar) sorguyu içeren kayıtlar;
-- önce başlangıcı eşleşenler, sonra en çok bilinenler.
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
    and (lower(m.title) like '%' || needle.n || '%' or lower(m.original_title) like '%' || needle.n || '%')
  order by
    (lower(m.title) like needle.n || '%' or lower(m.original_title) like needle.n || '%') desc,
    coalesce((m.metadata->>'vote_count')::int, 0) desc
  limit least(max_results, 20);
$$;

grant execute on function suggest_media(text, int) to anon, authenticated;
