-- İngilizce arayüzde içerik adı ve kapağı: isteğin dili (PostgREST Accept-Language başlığı) İngilizceyse
-- media_items.metadata.en katmanındaki ad / kapak (yoksa kayıtlı Türkçe değer). Sunucu fonksiyonlarından gelen
-- isteklerde başlık olmadığından Türkçe kalır.
create or replace function ui_lang() returns text
language sql stable as $$
  select case when coalesce(nullif(current_setting('request.headers', true), '')::json->>'accept-language', '')
                   ilike 'en%' then 'en' else 'tr' end;
$$;

create or replace function loc_title(p_title text, p_meta jsonb) returns text
language sql stable as $$
  select case when ui_lang() = 'en' then coalesce(nullif(p_meta->'en'->>'title', ''), p_title) else p_title end;
$$;

create or replace function loc_poster(p_poster text, p_meta jsonb) returns text
language sql stable as $$
  select case when ui_lang() = 'en' then coalesce(nullif(p_meta->'en'->>'poster_url', ''), p_poster) else p_poster end;
$$;

-- REST gömmeleri için hesaplanmış sütunlar: media_items(title:title_l, poster_url:poster_l)
create or replace function title_l(m media_items) returns text
language sql stable as $$ select loc_title(m.title, m.metadata); $$;
create or replace function poster_l(m media_items) returns text
language sql stable as $$ select loc_poster(m.poster_url, m.metadata); $$;

CREATE OR REPLACE FUNCTION public.activity_feed(p_limit integer DEFAULT 30, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(kind text, at timestamp with time zone, user_id uuid, username text, display_name text, avatar_url text, media_id uuid, media_type media_type, media_title text, poster_url text, status library_status, rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer, list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text, creation_id uuid, creation_kind creation_kind)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with following as (
    select f.following_id as id
    from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
  ),
  items as (
    select 'library'::text as kind, l.updated_at as at, l.user_id, l.media_id, l.status, l.rating,
           null::text as body, null::boolean as has_spoiler, null::uuid as list_id, null::uuid as meme_id, null::uuid as creation_id
    from user_library l
    where l.user_id in (select id from following) and l.source = 'manual'
    union all
    select 'review', r.created_at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null, null, null
    from reviews r
    where r.user_id in (select id from following)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null
    from lists li
    where li.user_id in (select id from following) and li.is_public
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null
    from memes x
    where x.user_id in (select id from following)
    union all
    -- Sizden gelenler: takip ettiklerinin eserleri.
    select 'creation', c.created_at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id
    from creations c
    where c.user_id in (select id from following)
  )
  select i.kind, i.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), i.status, i.rating, i.body, i.has_spoiler,
         i.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = i.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(mm.poster_url, mm.metadata) as poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = i.list_id and loc_poster(mm.poster_url, mm.metadata) is not null order by x.position limit 4) c), '{}') end,
         me.id, me.image_url, me.aspect, me.top_text, me.bottom_text,
         cr.id, cr.kind
  from items i
  join profiles p on p.id = i.user_id
  left join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  left join memes me on me.id = i.meme_id
  left join creations cr on cr.id = i.creation_id
  -- İçeriği olmayan yalnızca bağımsız GIF / memeler olabilir.
  where (m.id is not null or i.kind = 'meme') and (p_before is null or i.at < p_before)
  order by i.at desc
  limit least(p_limit, 100);
$function$;

CREATE OR REPLACE FUNCTION public.for_you_feed(p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS TABLE(kind text, at timestamp with time zone, user_id uuid, username text, display_name text, avatar_url text, media_id uuid, media_type media_type, media_title text, poster_url text, status library_status, rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer, list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text, creation_id uuid, creation_kind creation_kind, reason text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with me as (select auth.uid() as id),
  -- Takip ettiklerin de Sana özel'de (Twitter'daki gibi), daha üstte; yalnızca kendin ve engellediklerin hariç.
  excluded as (
    select (select id from me) as id
    union select b.blocked_id from blocks b where b.blocker_id = (select id from me)
  ),
  followed as (
    select f.following_id as id from follows f where f.follower_id = (select id from me)
  ),
  mine as (
    select l.media_id, (coalesce(l.rating, 0) >= 7 or l.status = 'completed') as liked
    from user_library l where l.user_id = (select id from me)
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
           null::uuid as creation_id
    from reviews r
    where r.created_at > now() - interval '180 days' and r.user_id not in (select id from excluded)
    union all
    select 'library', l.updated_at, l.user_id, l.media_id, l.status, l.rating, null, null, null, null, null
    from user_library l
    where l.updated_at > now() - interval '180 days' and l.rating >= 8 and l.source = 'manual'
      and l.user_id not in (select id from excluded)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null
    from lists li
    where li.is_public and li.created_at > now() - interval '180 days'
      and li.user_id not in (select id from excluded)
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null
    from memes x
    where x.created_at > now() - interval '180 days' and x.user_id not in (select id from excluded)
    union all
    select 'creation', c.created_at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id
    from creations c
    where c.created_at > now() - interval '180 days' and c.user_id not in (select id from excluded)
  ),
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.user_id in (select id from followed) then 1.5 else 0 end
                + case when i.kind in ('review', 'meme', 'creation') then 0.5 else 0 end) as score
    from items i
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
              when c.in_mine then 'Kütüphanende de var'
              when c.overlap is not null then 'Zevkiniz benziyor'
              else 'Toplulukta yeni' end
  from capped c
  join profiles p on p.id = c.user_id
  left join media_items m on m.id = c.media_id
  left join lists li on li.id = c.list_id
  left join memes me2 on me2.id = c.meme_id
  left join creations cr on cr.id = c.creation_id
  where c.nth <= 8 and not is_blocked_between(auth.uid(), c.user_id) and (m.id is not null or c.kind = 'meme')
  order by c.score desc, c.at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0);
$function$;

CREATE OR REPLACE FUNCTION public.group_upcoming_events(p_group uuid)
 RETURNS TABLE(id uuid, title text, starts_at timestamp with time zone, note text, created_by uuid, media_id uuid, media_title text, poster_url text, yes_count integer, maybe_count integer, no_count integer, my_response text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select e.id, e.title, e.starts_at, e.note, e.created_by, m.id, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata),
         (select count(*)::int from group_event_rsvps r where r.event_id = e.id and r.response = 'yes'),
         (select count(*)::int from group_event_rsvps r where r.event_id = e.id and r.response = 'maybe'),
         (select count(*)::int from group_event_rsvps r where r.event_id = e.id and r.response = 'no'),
         (select r.response from group_event_rsvps r where r.event_id = e.id and r.user_id = auth.uid())
  from group_events e
  left join media_items m on m.id = e.media_id
  where e.group_id = p_group and e.starts_at > now() - interval '3 hours'
  order by e.starts_at
  limit 10;
$function$;

CREATE OR REPLACE FUNCTION public.list_summaries(p_user uuid DEFAULT NULL::uuid, p_list uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, user_id uuid, username text, display_name text, avatar_url text, title text, description text, is_public boolean, updated_at timestamp with time zone, item_count integer, like_count integer, liked_by_me boolean, covers text[], types media_type[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select l.id, l.user_id, p.username, p.display_name, p.avatar_url, l.title, l.description, l.is_public, l.updated_at,
         (select count(*)::int from list_items i where i.list_id = l.id),
         (select count(*)::int from list_likes k where k.list_id = l.id),
         exists (select 1 from list_likes k where k.list_id = l.id and k.user_id = auth.uid()),
         case when l.cover_url is not null then array[l.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(m.poster_url, m.metadata) as poster_url, i.position from list_items i join media_items m on m.id = i.media_id
           where i.list_id = l.id and loc_poster(m.poster_url, m.metadata) is not null order by i.position limit 4) c), '{}') end,
         coalesce((select array_agg(distinct m.type) from list_items i join media_items m on m.id = i.media_id
           where i.list_id = l.id), '{}')
  from lists l
  join profiles p on p.id = l.user_id
  where (p_user is null or l.user_id = p_user)
    and (p_list is null or l.id = p_list)
  order by l.updated_at desc
  limit 100;
$function$;

CREATE OR REPLACE FUNCTION public.meme_summaries(p_media uuid DEFAULT NULL::uuid, p_meme uuid DEFAULT NULL::uuid, p_user uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 30, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_popular boolean DEFAULT false, p_query text DEFAULT NULL::text, p_scene text DEFAULT NULL::text, p_kind text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean, user_id uuid, username text, display_name text, avatar_url text, media_id uuid, media_type media_type, media_title text, like_count integer, liked_by_me boolean, comment_count integer, scene text, is_clip boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with base as (
    select x.*,
           (select count(*)::int from meme_likes k where k.meme_id = x.id) as likes,
           (select count(*)::int from comments c where c.target_type = 'meme' and c.target_id = x.id) as comments_n
    from memes x
    where (p_media is null or x.media_id = p_media)
      and (p_meme is null or x.id = p_meme)
      and (p_user is null or x.user_id = p_user)
      and (p_scene is null or x.scene = p_scene)
      and (p_kind is null
           or (p_kind = 'clip') = (x.clip_youtube_id is not null or x.video_url is not null))
      and (p_before is null or x.created_at < p_before)
      and (p_query is null or x.top_text ilike '%' || p_query || '%' or x.bottom_text ilike '%' || p_query || '%'
           or exists (select 1 from media_items mi where mi.id = x.media_id and loc_title(mi.title, mi.metadata) ilike '%' || p_query || '%')
           or exists (select 1 from profiles pu where pu.id = x.user_id
                      and (pu.username ilike '%' || p_query || '%' or pu.display_name ilike '%' || p_query || '%')))
  )
  select b.id, b.created_at, b.image_url, b.aspect, b.top_text, b.bottom_text, b.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata),
         b.likes,
         exists (select 1 from meme_likes k where k.meme_id = b.id and k.user_id = auth.uid()),
         b.comments_n,
         b.scene,
         (b.clip_youtube_id is not null or b.video_url is not null)
  from base b
  join profiles p on p.id = b.user_id
  left join media_items m on m.id = b.media_id
  order by case when p_popular then b.likes + 2 * b.comments_n else 0 end desc, b.created_at desc
  limit least(p_limit, 100);
$function$;

CREATE OR REPLACE FUNCTION public.my_calendar()
 RETURNS TABLE(media_id uuid, media_type media_type, title text, poster_url text, status library_status, kind text, event_date date, label text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), l.status, e.kind, e.event_date, e.label
  from user_library l
  join media_events e on e.media_id = l.media_id
  join media_items m on m.id = l.media_id
  where l.user_id = auth.uid()
    and e.event_date between current_date - 1 and current_date + 180
    and l.status <> 'dropped'
  order by e.event_date, loc_title(m.title, m.metadata)
  limit 300;
$function$;

CREATE OR REPLACE FUNCTION public.my_deals()
 RETURNS TABLE(media_id uuid, title text, poster_url text, currency text, initial_cents integer, final_cents integer, discount_percent integer, lowest_cents integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select m.id, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), p.currency, p.initial_cents, p.final_cents, p.discount_percent, p.lowest_cents
  from user_library l
  join game_prices p on p.media_id = l.media_id
  join media_items m on m.id = l.media_id
  where l.user_id = auth.uid() and l.status = 'planned' and not l.owned and p.discount_percent > 0
  order by p.discount_percent desc, loc_title(m.title, m.metadata)
  limit 40;
$function$;

CREATE OR REPLACE FUNCTION public.my_groups()
 RETURNS TABLE(id uuid, name text, role text, media_id uuid, media_type media_type, media_title text, poster_url text, list_id uuid, list_title text, member_count integer, member_avatars text[], last_message text, last_message_at timestamp with time zone, last_sender text, last_spoiler boolean, unread bigint, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select g.id, g.name, me.role, m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), li.id, li.title,
         (select count(*)::int from chat_group_members x where x.group_id = g.id),
         coalesce((select array_agg(p.avatar_url) from (
           select pr.avatar_url from chat_group_members x join profiles pr on pr.id = x.user_id
           where x.group_id = g.id and x.user_id <> auth.uid() order by x.joined_at limit 3) p), '{}'),
         lm.body, lm.created_at, lm.sender, lm.has_spoiler,
         (select count(*) from chat_group_messages x
           where x.group_id = g.id and x.sender_id <> auth.uid() and x.created_at > me.last_read_at),
         g.updated_at
  from chat_group_members me
  join chat_groups g on g.id = me.group_id
  left join media_items m on m.id = g.media_id
  left join lists li on li.id = g.list_id
  left join lateral (
    select x.body, x.created_at, coalesce(pr.display_name, pr.username) as sender, x.has_spoiler
    from chat_group_messages x join profiles pr on pr.id = x.sender_id
    where x.group_id = g.id order by x.created_at desc limit 1
  ) lm on true
  where me.user_id = auth.uid()
  order by coalesce(lm.created_at, g.updated_at) desc
  limit 200;
$function$;

CREATE OR REPLACE FUNCTION public.my_recommendation_threads()
 RETURNS TABLE(id uuid, direction text, created_at timestamp with time zone, note text, rec_read_at timestamp with time zone, other_id uuid, other_username text, other_display_name text, other_avatar_url text, media_id uuid, media_type media_type, media_title text, poster_url text, media_year integer, list_id uuid, list_title text, list_count integer, list_covers text[], last_message text, last_message_at timestamp with time zone, last_sender_id uuid, unread bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select r.id,
         case when r.to_user = auth.uid() then 'received' else 'sent' end,
         r.created_at, r.note, r.read_at,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), m.year,
         li.id, li.title,
         (select count(*)::int from list_items x where x.list_id = li.id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(mm.poster_url, mm.metadata) as poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = li.id and loc_poster(mm.poster_url, mm.metadata) is not null order by x.position limit 4) c), '{}') end,
         lm.body, lm.created_at, lm.sender_id,
         (select count(*) from recommendation_messages x
           where x.recommendation_id = r.id and x.sender_id <> auth.uid() and x.read_at is null)
  from recommendations r
  join profiles p on p.id = case when r.to_user = auth.uid() then r.from_user else r.to_user end
  left join media_items m on m.id = r.media_id
  left join lists li on li.id = r.list_id
  left join lateral (
    select body, created_at, sender_id from recommendation_messages
    where recommendation_id = r.id order by created_at desc limit 1
  ) lm on true
  where auth.uid() in (r.from_user, r.to_user)
    and not is_blocked_between(r.from_user, r.to_user)
    and (m.id is not null or li.id is not null)
  order by coalesce(lm.created_at, r.created_at) desc
  limit 200;
$function$;

CREATE OR REPLACE FUNCTION public.my_sponsored(p_limit integer DEFAULT 3)
 RETURNS TABLE(id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text, media_id uuid, media_title text, media_poster text, creation_id uuid)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with taste as (
    select m.type, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = auth.uid() and (coalesce(l.rating, 0) >= 7 or l.status in ('completed', 'planned', 'in_progress'))
    order by l.updated_at desc
    limit 300
  ),
  my_types as (select distinct type from taste),
  my_genres as (select distinct g from taste, unnest(taste.genres) g),
  scored as (
    select s.*,
      s.weight
        * (1 + case when cardinality(s.target_types) = 0 then 0
                    when exists (select 1 from my_types t where t.type = any (s.target_types)) then 2 else -1 end)
        * (1 + (select count(*) from my_genres mg where mg.g = any (s.target_genres)))
        * random() as score,
      (cardinality(s.target_types) = 0 or exists (select 1 from my_types t where t.type = any (s.target_types)))
        as type_ok
    from sponsored_placements s
    where s.active and s.status = 'approved' and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
      and (s.requested_by is null or s.requested_by <> auth.uid())
  )
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url,
         s.media_id, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), s.creation_id
  from scored s
  left join media_items m on m.id = s.media_id
  where auth.uid() is not null and s.type_ok
    -- Destekçiler akışta sponsorlu kart görmez.
    and not coalesce((select p.is_supporter from profiles p where p.id = auth.uid()), false)
  order by s.score desc
  limit least(p_limit, 5);
$function$;

CREATE OR REPLACE FUNCTION public.my_starred_memes(p_limit integer DEFAULT 60)
 RETURNS TABLE(id uuid, image_url text, aspect real, top_text text, bottom_text text, media_title text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select x.id, x.image_url, x.aspect, x.top_text, x.bottom_text, loc_title(m.title, m.metadata)
  from meme_stars s
  join memes x on x.id = s.meme_id
  join media_items m on m.id = x.media_id
  where s.user_id = auth.uid()
  order by s.created_at desc
  limit least(p_limit, 200);
$function$;
