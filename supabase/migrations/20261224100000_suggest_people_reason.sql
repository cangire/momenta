-- Tanıyabileceğin kişiler: ortak içeriğe ek olarak aynı sanatçı ve aynı tür de sıraya girer, neden önerildiği döner.
-- reason: { kind: 'title' | 'artist' | 'genre', type, value, now }
--   title: ikisinin de kütüphanesinde olan içerik (önce ikisinin de şu an sürdürdüğü, sonra az kişide olan)
--   artist: ikisinin de dinlediği sanatçı; genre: ikisinin de en az iki içerikle sevdiği tür
-- Neden olarak yalnızca eğlence türleri adıyla anılır: makale, kitap, podcast ve YouTube'daki konular (sağlık, siyaset,
-- inanç…) kişi hakkında hassas bir şey söyleyebilir; onlar yalnızca "N ortak" sayısına girer. Bırakılanlar sayılmaz.
-- Kütüphaneler zaten herkese açık okunur; gizli hesaplar önerilmez.
drop function suggest_people(int);
create function suggest_people(p_limit int default 10)
returns table (id uuid, username text, display_name text, avatar_url text, common int, followers int, reason jsonb)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  mine_all as (select l.media_id from user_library l where l.user_id = (select uid from me)),
  cand as (
    select p.id, p.username, p.display_name, p.avatar_url,
      (select count(*) from user_library l join mine_all m on m.media_id = l.media_id where l.user_id = p.id)::int as common,
      (select count(*) from follows f where f.following_id = p.id)::int as followers,
      (select count(*) from user_library l where l.user_id = p.id)::int as lib
    from profiles p
    where (select uid from me) is not null
      and p.id <> (select uid from me)
      and not p.is_private
      and p.username is not null
      and not is_blocked_between((select uid from me), p.id)
      and not exists (select 1 from mutes x where x.muter_id = (select uid from me) and x.muted_id = p.id)
      and not exists (select 1 from follows f where f.follower_id = (select uid from me) and f.following_id = p.id)
      and not exists (select 1 from follow_requests r
                      where r.requester_id = (select uid from me) and r.target_id = p.id)
  ),
  -- Benzerlik ayrıntısı yalnızca ilk 200 aday için hesaplanır (hesap sayısı artınca da hızlı kalsın).
  pool as materialized (
    select * from cand c where c.lib > 0
    order by c.common desc, c.followers desc, c.lib desc, c.username limit 200
  ),
  items as materialized (
    select l.user_id, l.media_id, l.updated_at, l.status = 'in_progress' as now, m.type::text as type,
      m.title, m.metadata, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.status <> 'dropped'
      and m.type::text in ('movie', 'tv', 'anime', 'manga', 'novel', 'comic', 'game', 'music')
      and (l.user_id = (select uid from me) or l.user_id in (select pool.id from pool))
  ),
  titles as (
    select distinct on (t.user_id) t.user_id,
      jsonb_build_object('kind', 'title', 'type', t.type, 'value', loc_title(t.title, t.metadata),
                         'now', t.now and i.now) as r
    from items t join items i on i.media_id = t.media_id and i.user_id = (select uid from me)
    where t.user_id <> (select uid from me)
    order by t.user_id, (t.now and i.now) desc,
      (select count(*) from user_library x where x.media_id = t.media_id), t.updated_at desc, t.media_id
  ),
  artist_of as (
    select distinct on (s.user_id, lower(a)) s.user_id, lower(a) as key, a as name
    from items s
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(s.metadata->'artists') = 'array' then s.metadata->'artists' else '[]'::jsonb end) a
    where s.type = 'music'
    order by s.user_id, lower(a), a
  ),
  artists as (
    select t.user_id, count(*) as n, min(t.name) as name
    from artist_of t join artist_of i on i.key = t.key and i.user_id = (select uid from me)
    where t.user_id <> (select uid from me)
    group by t.user_id
  ),
  genre_of as (
    select s.user_id, s.type, g, count(*) as n
    from items s cross join lateral unnest(s.genres) g
    where g not in ('Albüm', 'Şarkı', 'Single', 'EP', 'Müzik', 'TV Filmi', 'Erken Erişim', 'Yetişkin', 'Erotik', 'Ecchi',
                    'Hentai')
    group by 1, 2, 3 having count(*) >= 2
  ),
  genres as (
    select t.user_id, count(*) as n,
      (array_agg(jsonb_build_object('kind', 'genre', 'type', t.type, 'value', t.g)
                 order by least(t.n, i.n) desc, t.g, t.type))[1] as r
    from genre_of t join genre_of i on i.type = t.type and i.g = t.g and i.user_id = (select uid from me)
    where t.user_id <> (select uid from me)
    group by t.user_id
  )
  select c.id, c.username, c.display_name, c.avatar_url, c.common, c.followers,
    coalesce(t.r,
      case when a.name is not null then jsonb_build_object('kind', 'artist', 'type', 'music', 'value', a.name) end,
      g.r) as reason
  from pool c
  left join titles t on t.user_id = c.id
  left join artists a on a.user_id = c.id
  left join genres g on g.user_id = c.id
  -- Ortak içerik en güçlü işaret; sanatçı ve tür üçten fazlaysa daha çok puan getirmez.
  order by c.common * 3 + least(coalesce(a.n, 0), 3) * 2 + least(coalesce(g.n, 0), 3) desc,
    c.followers desc, c.lib desc, c.username
  limit least(greatest(coalesce(p_limit, 10), 1), 20);
$$;
revoke execute on function suggest_people(int) from public, anon;
grant execute on function suggest_people(int) to authenticated;
