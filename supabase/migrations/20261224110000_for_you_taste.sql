-- Sana özel: gönderinin içeriği dinlediğin bir sanatçıdan ya da sevdiğin bir türdense öne çıkar ve kartın üstünde bu
-- neden yazar. Neden metinleri artık arayüz diline göre (İngilizcede de Türkçe geliyordu). İmza değişmedi.
create or replace function for_you_feed(p_limit integer default 30, p_offset integer default 0, p_posts boolean default false)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text, status library_status,
  rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer,
  list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind, reason text, post_id uuid
)
language sql stable set search_path = public as $$
  with me as (select auth.uid() as id),
  excluded as (
    select (select id from me) as id
    union select b.blocked_id from blocks b where b.blocker_id = (select id from me)
    union select mu.muted_id from mutes mu where mu.muter_id = (select id from me)
  ),
  followed as (
    select f.following_id as id from follows f where f.follower_id = (select id from me)
  ),
  mine as (
    select l.media_id, (coalesce(l.rating, 0) >= 7 or l.status = 'completed') as liked,
           -- Yeni kullanıcının listesi çoğunlukla "Sonra": o da ilgi sayılır; bırakılan ve düşük puanlı sayılmaz.
           (l.status <> 'dropped' and coalesce(l.rating, 7) >= 6) as interest
    from user_library l where l.user_id = (select id from me)
  ),
  mine_items as materialized (
    select m.type, m.genres, m.metadata->'artists' as artists
    from mine join media_items m on m.id = mine.media_id where mine.interest
  ),
  -- Her içerik türünde en sevdiğin üç tür (korku filmi seven korku oyunu sevmeyebilir; büyük oyun kütüphanesi diğer
  -- türleri bastırmasın).
  my_genres as materialized (
    select r.type, r.g from (
    select s.type, g, row_number() over (partition by s.type order by count(*) desc, g) as nth from mine_items s cross join lateral unnest(s.genres) g
    where s.type::text in ('movie', 'tv', 'anime', 'manga', 'novel', 'comic', 'game', 'music')
      and g not in ('Albüm', 'Şarkı', 'Single', 'EP', 'Müzik', 'TV Filmi', 'Erken Erişim', 'Yetişkin', 'Erotik',
                    'Ecchi', 'Hentai')
    group by s.type, g having count(*) >= 2
    ) r where r.nth <= 3
  ),
  my_artists as materialized (
    select distinct lower(a) as key
    from mine_items s cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(s.artists) = 'array' then s.artists else '[]'::jsonb end) a
    where s.type = 'music'
  ),
  neighbours as (
    select o.user_id, count(*) as overlap
    from user_library o
    join mine m on m.media_id = o.media_id and m.liked
    where (coalesce(o.rating, 0) >= 7 or o.status = 'completed')
      and o.user_id not in (select id from excluded)
    group by o.user_id
    having count(*) >= 2
    order by count(*) desc
    limit 200
  ),
  items as (
    select 'review'::text as kind, r.created_at as at, r.user_id, r.media_id, null::library_status as status,
           null::smallint as rating, r.body, r.has_spoiler, null::uuid as list_id, null::uuid as meme_id,
           null::uuid as creation_id, null::uuid as post_id
    from reviews r
    where r.created_at > now() - interval '180 days' and r.user_id not in (select id from excluded)
    union all
    select 'library', l.updated_at, l.user_id, l.media_id, l.status, l.rating, null, null, null, null, null, null
    from user_library l
    where l.updated_at > now() - interval '180 days' and l.rating >= 8 and l.source = 'manual'
      and l.user_id not in (select id from excluded)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null, null
    from lists li
    where li.is_public and li.created_at > now() - interval '180 days'
      and li.user_id not in (select id from excluded)
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null, null
    from memes x
    where x.created_at > now() - interval '180 days' and x.user_id not in (select id from excluded)
    union all
    select 'creation', c.created_at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id, null
    from creations c
    where c.created_at > now() - interval '180 days' and c.user_id not in (select id from excluded)
    union all
    select 'post', g.created_at, g.user_id, g.media_id, null, null, g.body, g.has_spoiler, null, null, null, g.id
    from posts g
    where p_posts and g.created_at > now() - interval '180 days' and g.user_id not in (select id from excluded)
  ),
  -- İçeriğin sana uyan yanı: dinlediğin sanatçı ya da sevdiğin tür.
  matched as (
    select i.*,
           (select a from jsonb_array_elements_text(
              case when m.type = 'music' and jsonb_typeof(m.metadata->'artists') = 'array'
                   then m.metadata->'artists' else '[]'::jsonb end) a
            where lower(a) in (select key from my_artists) limit 1) as artist,
           (select g.g from my_genres g where g.type = m.type and g.g = any (m.genres) order by g.g limit 1) as genre
    from items i left join media_items m on m.id = i.media_id
  ),
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + case when i.artist is not null then 1.2 when i.genre is not null then 0.8 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.user_id in (select id from followed) then 1.5 else 0 end
                + case when i.kind in ('review', 'meme', 'creation', 'post') then 0.5 else 0 end) as score
    from matched i
    left join neighbours n on n.user_id = i.user_id
  ),
  capped as (
    select s.*, row_number() over (partition by s.user_id order by s.score desc) as nth from scored s
  )
  select c.kind, c.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), c.status, c.rating, c.body, c.has_spoiler,
         c.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = c.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(q.poster_url order by q.position) from (
           select loc_poster(mm.poster_url, mm.metadata) as poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = c.list_id and loc_poster(mm.poster_url, mm.metadata) is not null order by x.position limit 4) q), '{}') end,
         me2.id, me2.image_url, me2.aspect, me2.top_text, me2.bottom_text,
         cr.id, cr.kind,
         case when c.user_id in (select id from followed) then null
              when c.in_mine then case when ui_lang() = 'en' then 'In your library too' else 'Kütüphanende de var' end
              when c.artist is not null then
                case when ui_lang() = 'en' then 'You listen to ' || c.artist else 'Dinlediğin sanatçı: ' || c.artist end
              -- Tür adları katalogda Türkçe: İngilizcede adı yazılmaz.
              when c.genre is not null then
                case when ui_lang() = 'en' then 'A genre you like' else 'Sevdiğin türden: ' || c.genre end
              when c.overlap is not null then
                case when ui_lang() = 'en' then 'You have similar taste' else 'Zevkiniz benziyor' end
              when ui_lang() = 'en' then 'New in the community'
              else 'Toplulukta yeni' end,
         c.post_id
  from capped c
  join profiles p on p.id = c.user_id
  left join media_items m on m.id = c.media_id
  left join lists li on li.id = c.list_id
  left join memes me2 on me2.id = c.meme_id
  left join creations cr on cr.id = c.creation_id
  where c.nth <= 8 and not is_blocked_between(auth.uid(), c.user_id) and (m.id is not null or c.kind in ('meme', 'post'))
  order by c.score desc, c.at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0);
$$;
