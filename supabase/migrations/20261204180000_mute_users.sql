-- Sessize alma: takipten çıkmadan birinin paylaşımlarını görmemek. Karşı taraf bilmez (yalnızca sessize alan
-- görür). Sessize alınanın anlık / kesitleri, eserleri, yorum ve kütüphane hareketleri akışlarda (Takip, Sana özel),
-- eser sayfalarındaki ve topluluk listelerindeki paylaşımlarda görünmez; yeni eser bildirimi gelmez. Profiline
-- girince, doğrudan bağlantıyla ve sohbette görünür (engellemeden farkı bu).
create table if not exists mutes (
  muter_id uuid not null references profiles(id) on delete cascade,
  muted_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  check (muter_id <> muted_id)
);
alter table mutes enable row level security;
create policy "sessize aldıklarım" on mutes for select using (muter_id = auth.uid());
create policy "sessize al" on mutes for insert with check (muter_id = auth.uid());
create policy "sesi aç" on mutes for delete using (muter_id = auth.uid());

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
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = f.following_id)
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
    -- Sessize alınanlar: paylaşımları akışta görünmez.
    union select mu.muted_id from mutes mu where mu.muter_id = (select id from me)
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
      -- Sessize alınanların paylaşımları listelerde görünmez (profilinde ve doğrudan bağlantıyla görünür).
      and (p_user is not null or p_meme is not null or not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = x.user_id))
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

CREATE OR REPLACE FUNCTION public.creation_summaries(p_kind creation_kind DEFAULT NULL::creation_kind, p_creation uuid DEFAULT NULL::uuid, p_user uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 30, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_query text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, kind creation_kind, title text, description text, body text, cover_url text, link_url text, has_spoiler boolean, user_id uuid, username text, display_name text, avatar_url text, like_count integer, liked_by_me boolean, comment_count integer, critique_count integer, release_date date, media_id uuid, my_status library_status)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select c.id, c.created_at, c.kind, c.title, c.description,
         case when p_creation is not null then c.body else left(c.body, 300) end,
         c.cover_url, c.link_url, c.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         (select count(*)::int from creation_likes k where k.creation_id = c.id),
         exists (select 1 from creation_likes k where k.creation_id = c.id and k.user_id = auth.uid()),
         (select count(*)::int from comments x where x.target_type = 'creation' and x.target_id = c.id),
         (select count(*)::int from comments x where x.target_type = 'creation' and x.target_id = c.id and x.is_critique),
         c.release_date, c.media_id,
         (select l.status from user_library l where l.user_id = auth.uid() and l.media_id = c.media_id)
  from creations c
  join profiles p on p.id = c.user_id
  where (p_kind is null or c.kind = p_kind)
    and (p_creation is null or c.id = p_creation)
    and (p_user is null or c.user_id = p_user)
    and (p_before is null or c.created_at < p_before)
    and (p_user is not null or p_creation is not null or not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = c.user_id))
    and (p_query is null or c.title ilike '%' || p_query || '%' or c.description ilike '%' || p_query || '%'
         or p.username ilike '%' || p_query || '%' or p.display_name ilike '%' || p_query || '%')
  order by c.created_at desc
  limit least(p_limit, 100);
$function$;

CREATE OR REPLACE FUNCTION public.on_creation_notify_followers()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  n int;
  who text := display_name_of(new.user_id);
begin
  if current_setting('momenta.restoring', true) = '1' then return new; end if;
  insert into notifications (user_id, actor_id, kind, title, body, url)
  select f.follower_id, new.user_id, 'creation',
         who || case when is_en(f.follower_id) then ' shared a new creation' else ' yeni bir eser paylaştı' end,
         left(new.title || ' · ' || new.description, 180),
         '/creation/' || new.id
  from follows f
  where f.following_id = new.user_id
    and not is_blocked_between(f.follower_id, new.user_id)
    and not exists (select 1 from mutes mu where mu.muter_id = f.follower_id and mu.muted_id = new.user_id)
  limit 5000;
  get diagnostics n = row_count;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return new;
end; $function$;
