-- Oyunlarda Steam inceleme özeti (olumlu oran + toplam), metadata.steam_reviews.
-- Gece işi steam-reviews yazar; oyun sayfası açılınca media-detail de tazeler.

create or replace function games_needing_steam_reviews(p_limit int default 200)
returns table (id uuid, steam_appid int)
language sql stable security definer set search_path = public, extensions as $$
  select m.id, (m.metadata->>'steam_appid')::int
  from media_items m
  where m.type = 'game'
    and jsonb_typeof(m.metadata->'steam_appid') = 'number'
    and (m.metadata->>'steam_reviews_checked_at' is null
         or (m.metadata->>'steam_reviews_checked_at')::timestamptz < now() - interval '30 days')
  order by (m.metadata->>'steam_reviews_checked_at') is null desc,
           exists (select 1 from user_library l where l.media_id = m.id) desc,
           m.updated_at desc
  limit least(p_limit, 500);
$$;
revoke execute on function games_needing_steam_reviews(int) from public, anon, authenticated;
grant execute on function games_needing_steam_reviews(int) to service_role;

-- p_reviews boşsa (az inceleme / Steam yanıt vermedi) eski özet korunur, yalnızca denendi işareti düşer.
create or replace function set_steam_reviews(p_id uuid, p_reviews jsonb) returns void
language sql security definer set search_path = public, extensions as $$
  update media_items
  set metadata = metadata
        || case when p_reviews is null or jsonb_typeof(p_reviews) <> 'object' then '{}'::jsonb
                else jsonb_build_object('steam_reviews', p_reviews) end
        || jsonb_build_object('steam_reviews_checked_at', now())
  where id = p_id and type = 'game';
$$;
revoke execute on function set_steam_reviews(uuid, jsonb) from public, anon, authenticated;
grant execute on function set_steam_reviews(uuid, jsonb) to service_role;

select cron.schedule('steam-reviews', '10 5 * * *', $cron$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/steam-reviews',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$cron$);
