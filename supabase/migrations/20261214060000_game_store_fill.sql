-- Gece işi steam-reviews: türü ya da yılı eksik oyunlarda Steam mağazasından tür (Türkçe) ve çıkış yılı da doldurulur.
-- Yalnızca eksik alan yazılır; IGDB / kaynak verisi ezilmez.

drop function if exists games_needing_steam_reviews(int);
create function games_needing_steam_reviews(p_limit int default 200)
returns table (id uuid, steam_appid int, needs_info boolean)
language sql stable security definer set search_path = public, extensions as $$
  select m.id, (m.metadata->>'steam_appid')::int, (cardinality(m.genres) = 0 or m.year is null)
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

create or replace function set_game_store_info(p_id uuid, p_genres text[], p_year int) returns void
language sql security definer set search_path = public, extensions as $$
  update media_items
  set genres = case when cardinality(genres) = 0 and cardinality(coalesce(p_genres, '{}')) > 0
                    then p_genres[1:5] else genres end,
      year = coalesce(year, case when p_year between 1970 and extract(year from now())::int + 1 then p_year end)
  where id = p_id and type = 'game';
$$;
revoke execute on function set_game_store_info(uuid, text[], int) from public, anon, authenticated;
grant execute on function set_game_store_info(uuid, text[], int) to service_role;
