-- Kitaplarda Open Library'den gelmeyen tür / kapak için Apple Books (gece işi book-details, "apple" adımı).
-- Yalnızca eksik alan yazılır; her kitap 60 günde bir denenir.

create or replace function books_needing_apple_info(p_limit int default 15)
returns table (id uuid, title text, author text)
language sql stable security definer set search_path = public, extensions as $$
  select m.id, m.title, m.metadata->'authors'->>0
  from media_items m
  where m.type = 'book'
    and m.metadata->>'ol_checked_at' is not null
    and (cardinality(m.genres) = 0 or m.poster_url is null)
    and (m.metadata->>'apple_checked_at' is null
         or (m.metadata->>'apple_checked_at')::timestamptz < now() - interval '60 days')
  -- Önce kütüphanelerde olanlar, sonra baskı sayısı çok olanlar (aramadan düşmüş önemsiz kayıtlar sona kalır).
  order by exists (select 1 from user_library l where l.media_id = m.id) desc,
           coalesce((m.metadata->>'edition_count')::int, 0) desc, m.updated_at desc
  limit least(p_limit, 50);
$$;
revoke execute on function books_needing_apple_info(int) from public, anon, authenticated;
grant execute on function books_needing_apple_info(int) to service_role;

create or replace function set_book_apple_info(p_id uuid, p_genres text[], p_poster text)
returns void
language sql security definer set search_path = public, extensions as $$
  update media_items
  set genres = case when cardinality(genres) = 0 and cardinality(coalesce(p_genres, '{}')) > 0
                    then p_genres[1:3] else genres end,
      poster_url = case when poster_url is null and p_poster like 'https://%' then p_poster else poster_url end,
      metadata = metadata || jsonb_build_object('apple_checked_at', now())
  where id = p_id and type = 'book';
$$;
revoke execute on function set_book_apple_info(uuid, text[], text) from public, anon, authenticated;
grant execute on function set_book_apple_info(uuid, text[], text) to service_role;

-- Open Library adımından (08:25 TR) sonra, iTunes hız sınırı için ayrı çağrı.
select cron.schedule('book-details-apple', '45 5 * * *', $cron$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/book-details',
    body := '{"step":"apple"}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$cron$);
