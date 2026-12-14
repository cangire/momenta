-- Kitaplarda eksik tür ve puan: gece işi book-details Open Library'den doldurur (yalnızca eksik alan).

create or replace function books_needing_ol_info(p_limit int default 80)
returns table (id uuid, ol_work_id text)
language sql stable security definer set search_path = public, extensions as $$
  select m.id, m.metadata->>'ol_work_id'
  from media_items m
  where m.type = 'book'
    and coalesce(m.metadata->>'ol_work_id', '') <> ''
    and (cardinality(m.genres) = 0 or coalesce((m.metadata->>'vote_average')::numeric, 0) = 0)
    and (m.metadata->>'ol_checked_at' is null
         or (m.metadata->>'ol_checked_at')::timestamptz < now() - interval '60 days')
  order by exists (select 1 from user_library l where l.media_id = m.id) desc, m.updated_at desc
  limit least(p_limit, 200);
$$;
revoke execute on function books_needing_ol_info(int) from public, anon, authenticated;
grant execute on function books_needing_ol_info(int) to service_role;

create or replace function set_book_ol_info(p_id uuid, p_genres text[], p_vote_average numeric, p_vote_count int)
returns void
language sql security definer set search_path = public, extensions as $$
  update media_items
  set genres = case when cardinality(genres) = 0 and cardinality(coalesce(p_genres, '{}')) > 0
                    then p_genres[1:3] else genres end,
      metadata = metadata
        || case when coalesce((metadata->>'vote_average')::numeric, 0) = 0 and p_vote_average between 0.1 and 10
                then jsonb_build_object('vote_average', p_vote_average, 'vote_count', coalesce(p_vote_count, 0))
                else '{}'::jsonb end
        || jsonb_build_object('ol_checked_at', now())
  where id = p_id and type = 'book';
$$;
revoke execute on function set_book_ol_info(uuid, text[], numeric, int) from public, anon, authenticated;
grant execute on function set_book_ol_info(uuid, text[], numeric, int) to service_role;

select cron.schedule('book-details', '25 5 * * *', $cron$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/book-details',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$cron$);
