-- Akıştan gönderi: serbest metin ("Şunu izlediniz mi?", "Kitap kulübümüzün yeni kitabı bu, katılmak için yorum
-- yazın"). İsteğe bağlı bir içeriğe bağlanır ve spoiler işareti alır. Beğeni, yorum ve yeniden gönderi diğer akış
-- kartlarındaki gibi (post_likes, comments 'post', reposts 'post'). Takip akışında ve Sana özel'de görünür; yalnızca
-- `community` fonksiyonu (dil denetimiyle) yazar. Akış fonksiyonlarına p_posts eklendi: eski uygulama sürümleri
-- (p_posts göndermeyen) gönderi satırı almaz.

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  media_id uuid references media_items(id) on delete set null,
  has_spoiler boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists posts_user_at on posts (user_id, created_at desc);
create index if not exists posts_at on posts (created_at desc);
create index if not exists posts_media on posts (media_id);
alter table posts enable row level security;
create policy "gönderiler görünür" on posts for select using (not is_blocked_between(auth.uid(), user_id));
create policy "kendi gönderini sil" on posts for delete using (user_id = auth.uid());

create table if not exists post_likes (
  post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table post_likes enable row level security;
create policy "gönderi beğenileri görünür" on post_likes for select using (not is_blocked_between(auth.uid(), user_id));

-- Yorum, yeniden gönderi ve şikâyet hedefi olarak gönderi.
alter table comments drop constraint if exists comments_target_type_check;
alter table comments add constraint comments_target_type_check
  check (target_type in ('creation', 'meme', 'library', 'post'));
alter table reposts drop constraint if exists reposts_target_type_check;
alter table reposts add constraint reposts_target_type_check
  check (target_type in ('library', 'review', 'meme', 'creation', 'list', 'post'));
alter table reports drop constraint if exists reports_target_type_check;
alter table reports add constraint reports_target_type_check
  check (target_type in ('user', 'review', 'reply', 'meme', 'creation', 'comment', 'post'));

create trigger posts_delete_comments after delete on posts for each row execute function delete_target_comments('post');
create trigger posts_delete_reposts after delete on posts for each row execute function delete_target_reposts('post');

-- Gönderi sayfası: gönderi, yazan, bağlı içerik, yorum sayısı ve bakanın içeriği bitirip bitirmediği (spoiler).
create or replace function post_detail(p_id uuid)
returns table (
  id uuid, body text, has_spoiler boolean, created_at timestamptz,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text,
  comment_count int, viewer_done boolean
)
language sql stable set search_path = public as $$
  select x.id, x.body, x.has_spoiler, x.created_at,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata),
         (select count(*)::int from comments c where c.target_type = 'post' and c.target_id = x.id),
         exists (select 1 from user_library v where v.user_id = auth.uid() and v.media_id = x.media_id
                 and v.status = 'completed')
  from posts x
  join profiles p on p.id = x.user_id
  left join media_items m on m.id = x.media_id
  where x.id = p_id and not is_blocked_between(auth.uid(), x.user_id);
$$;
revoke all on function post_detail(uuid) from public, anon;
grant execute on function post_detail(uuid) to authenticated;

-- Yorum bildirimi: gönderi dalı.
create or replace function public.on_comment_notify()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare owner uuid; title text; link text; is_clip boolean; en boolean; lm uuid;
begin
  if new.target_type = 'creation' then
    select user_id, creations.title into owner, title from creations where id = new.target_id;
    link := '/creation/' || new.target_id;
    en := is_en(owner);
  elsif new.target_type = 'library' then
    select l.user_id, l.media_id into owner, lm from user_library l where l.id = new.target_id;
    select loc_title(m.title, m.metadata) into title from media_items m where m.id = lm;
    link := '/activity?user=' || owner || '&media=' || lm;
    en := is_en(owner);
  elsif new.target_type = 'post' then
    select x.user_id into owner from posts x where x.id = new.target_id;
    en := is_en(owner);
    title := case when en then 'Your post' else 'Gönderin' end;
    link := '/post/' || new.target_id;
  else
    select user_id, clip_youtube_id is not null or video_url is not null
      into owner, is_clip from memes where id = new.target_id;
    en := is_en(owner);
    title := case when en then case when is_clip then 'Your clip' else 'Your moment' end
                  else case when is_clip then 'Kesitin' else 'Anlığın' end end;
    link := '/meme/' || new.target_id;
  end if;
  if owner is null or owner = new.user_id then return new; end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case
      when en then case when new.is_critique then ' wrote a critique' else ' commented' end
      else case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end end,
    coalesce(title, '') || ': ' || new.body, link);
  return new;
end; $function$;

-- Beğeni / yeniden gönderi hedefleri: gönderi eklendi.
create or replace function post_target(p_type text, p_id uuid, p_user uuid, p_media uuid)
returns table (id uuid, owner uuid)
language sql stable security definer set search_path = public as $$
  select l.id, l.user_id from user_library l
  where p_type = 'library' and ((p_id is not null and l.id = p_id) or (p_id is null and l.user_id = p_user and l.media_id = p_media))
  union all
  select r.id, r.user_id from reviews r
  where p_type = 'review' and ((p_id is not null and r.id = p_id) or (p_id is null and r.user_id = p_user and r.media_id = p_media))
  union all
  select x.id, x.user_id from memes x where p_type = 'meme' and x.id = p_id
  union all
  select c.id, c.user_id from creations c where p_type = 'creation' and c.id = p_id
  union all
  select li.id, li.user_id from lists li where p_type = 'list' and li.id = p_id and li.is_public
  union all
  select g.id, g.user_id from posts g where p_type = 'post' and g.id = p_id
  limit 1;
$$;
revoke all on function post_target(text, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function set_post_like(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if p_on and is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if p_type = 'library' then
    if not p_on then
      delete from library_likes where library_id = tg.id and user_id = me;
      return;
    end if;
    insert into library_likes (library_id, user_id) values (tg.id, me) on conflict do nothing;
    if found then
      perform notify(tg.owner, me, 'like',
        display_name_of(me) || case when is_en(tg.owner) then ' liked your activity' else ' hareketini beğendi' end,
        (select loc_title(m.title, m.metadata) from user_library l join media_items m on m.id = l.media_id where l.id = tg.id),
        '/activity?user=' || tg.owner || '&media=' || (select media_id from user_library where id = tg.id));
    end if;
  elsif p_type = 'post' then
    if not p_on then
      delete from post_likes where post_id = tg.id and user_id = me;
      return;
    end if;
    insert into post_likes (post_id, user_id) values (tg.id, me) on conflict do nothing;
    if found then
      perform notify(tg.owner, me, 'like',
        display_name_of(me) || case when is_en(tg.owner) then ' liked your post' else ' gönderini beğendi' end,
        (select left(body, 120) from posts where id = tg.id),
        '/post/' || tg.id);
    end if;
  elsif p_type = 'review' then
    if p_on then insert into review_likes (review_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from review_likes where review_id = tg.id and user_id = me; end if;
  elsif p_type = 'meme' then
    if p_on then insert into meme_likes (meme_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from meme_likes where meme_id = tg.id and user_id = me; end if;
  elsif p_type = 'creation' then
    if p_on then insert into creation_likes (creation_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from creation_likes where creation_id = tg.id and user_id = me; end if;
  else
    raise exception 'Beğenilemez';
  end if;
end; $$;

create or replace function set_repost(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if not p_on then
    delete from reposts where user_id = me and target_type = p_type and target_id = tg.id;
    return;
  end if;
  if tg.owner = me then raise exception 'Kendi gönderini yeniden gönderemezsin'; end if;
  if is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if (select count(*) from reposts where user_id = me and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Çok hızlı; biraz sonra tekrar dene';
  end if;
  insert into reposts (user_id, target_type, target_id) values (me, p_type, tg.id) on conflict do nothing;
  if found then
    perform notify(tg.owner, me, 'repost',
      display_name_of(me) || case when is_en(tg.owner) then ' reposted your post' else ' gönderini yeniden gönderdi' end,
      null,
      case p_type
        when 'meme' then '/meme/' || tg.id
        when 'creation' then '/creation/' || tg.id
        when 'list' then '/list/' || tg.id
        when 'post' then '/post/' || tg.id
        else '/activity?user=' || tg.owner || '&media=' || coalesce(p_media,
          (select media_id from user_library where id = tg.id), (select media_id from reviews where id = tg.id))
      end);
  end if;
end; $$;

create or replace function feed_stats(p_items jsonb)
returns table (k text, likes int, liked boolean, reposts int, reposted boolean)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 200
  ),
  tg as (
    select r.k, r.t, x.id from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
  )
  select tg.k,
         case tg.t
           when 'library' then (select count(*)::int from library_likes l where l.library_id = tg.id)
           when 'review' then (select count(*)::int from review_likes l where l.review_id = tg.id)
           when 'meme' then (select count(*)::int from meme_likes l where l.meme_id = tg.id)
           when 'creation' then (select count(*)::int from creation_likes l where l.creation_id = tg.id)
           when 'post' then (select count(*)::int from post_likes l where l.post_id = tg.id)
           else 0 end,
         case tg.t
           when 'library' then exists (select 1 from library_likes l where l.library_id = tg.id and l.user_id = auth.uid())
           when 'review' then exists (select 1 from review_likes l where l.review_id = tg.id and l.user_id = auth.uid())
           when 'meme' then exists (select 1 from meme_likes l where l.meme_id = tg.id and l.user_id = auth.uid())
           when 'creation' then exists (select 1 from creation_likes l where l.creation_id = tg.id and l.user_id = auth.uid())
           when 'post' then exists (select 1 from post_likes l where l.post_id = tg.id and l.user_id = auth.uid())
           else false end,
         (select count(*)::int from reposts p where p.target_type = tg.t and p.target_id = tg.id),
         exists (select 1 from reposts p where p.target_type = tg.t and p.target_id = tg.id and p.user_id = auth.uid())
  from tg;
$$;

-- Takip akışı: gönderiler (kendi gönderilerin de) + post_id sütunu.
drop function if exists activity_feed(integer, timestamptz);
create function activity_feed(p_limit integer default 30, p_before timestamptz default null, p_posts boolean default false)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text, status library_status,
  rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer,
  list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind, post_id uuid
)
language sql stable set search_path = public as $$
  with following as (
    select f.following_id as id
    from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = f.following_id)
  ),
  items as (
    select 'library'::text as kind, l.updated_at as at, l.user_id, l.media_id, l.status, l.rating,
           null::text as body, null::boolean as has_spoiler, null::uuid as list_id, null::uuid as meme_id,
           null::uuid as creation_id, null::uuid as post_id
    from user_library l
    where l.user_id in (select id from following) and l.source = 'manual'
    union all
    select 'review', r.created_at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null, null, null, null
    from reviews r
    where r.user_id in (select id from following)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null, null
    from lists li
    where li.user_id in (select id from following) and li.is_public
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null, null
    from memes x
    where x.user_id in (select id from following)
    union all
    select 'creation', c.created_at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id, null
    from creations c
    where c.user_id in (select id from following)
    union all
    select 'post', g.created_at, g.user_id, g.media_id, null, null, g.body, g.has_spoiler, null, null, null, g.id
    from posts g
    where p_posts and (g.user_id in (select id from following) or g.user_id = auth.uid())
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
         cr.id, cr.kind, i.post_id
  from items i
  join profiles p on p.id = i.user_id
  left join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  left join memes me on me.id = i.meme_id
  left join creations cr on cr.id = i.creation_id
  -- İçeriği olmayan yalnızca bağımsız GIF / memeler ve gönderiler olabilir.
  where (m.id is not null or i.kind in ('meme', 'post')) and (p_before is null or i.at < p_before)
  order by i.at desc
  limit least(p_limit, 100);
$$;
revoke all on function activity_feed(integer, timestamptz, boolean) from public, anon;
grant execute on function activity_feed(integer, timestamptz, boolean) to authenticated;

drop function if exists for_you_feed(integer, integer);
create function for_you_feed(p_limit integer default 30, p_offset integer default 0, p_posts boolean default false)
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
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.user_id in (select id from followed) then 1.5 else 0 end
                + case when i.kind in ('review', 'meme', 'creation', 'post') then 0.5 else 0 end) as score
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
revoke all on function for_you_feed(integer, integer, boolean) from public, anon;
grant execute on function for_you_feed(integer, integer, boolean) to authenticated;

drop function if exists feed_reposts(integer, timestamptz);
create function feed_reposts(p_limit integer default 30, p_before timestamptz default null, p_posts boolean default false)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text, status library_status,
  rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer,
  list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind, repost_count integer, reposters text[], post_id uuid
)
language sql stable set search_path = public as $$
  with following as (
    select f.following_id as id from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = f.following_id)
  ),
  rp as (
    select p.target_type, p.target_id, max(p.created_at) as at, count(*)::int as n,
           (array_agg(coalesce(pr.display_name, pr.username) order by p.created_at desc))[1:2] as names
    from reposts p join profiles pr on pr.id = p.user_id
    where p.user_id in (select id from following) and (p_before is null or p.created_at < p_before)
      and (p_posts or p.target_type <> 'post')
    group by p.target_type, p.target_id
    order by max(p.created_at) desc
    limit least(p_limit, 100)
  ),
  items as (
    select 'library'::text as kind, rp.at, l.user_id, l.media_id, l.status, l.rating, null::text as body,
           null::boolean as has_spoiler, null::uuid as list_id, null::uuid as meme_id, null::uuid as creation_id,
           rp.n, rp.names, null::uuid as post_id
    from rp join user_library l on rp.target_type = 'library' and l.id = rp.target_id
    union all
    select 'review', rp.at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null, null, null, rp.n, rp.names, null
    from rp join reviews r on rp.target_type = 'review' and r.id = rp.target_id
    union all
    select 'list', rp.at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null, rp.n, rp.names, null
    from rp join lists li on rp.target_type = 'list' and li.id = rp.target_id and li.is_public
    union all
    select 'meme', rp.at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null, rp.n, rp.names, null
    from rp join memes x on rp.target_type = 'meme' and x.id = rp.target_id
    union all
    select 'creation', rp.at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id, rp.n, rp.names, null
    from rp join creations c on rp.target_type = 'creation' and c.id = rp.target_id
    union all
    select 'post', rp.at, g.user_id, g.media_id, null, null, g.body, g.has_spoiler, null, null, null, rp.n, rp.names, g.id
    from rp join posts g on rp.target_type = 'post' and g.id = rp.target_id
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
         cr.id, cr.kind, i.n, i.names, i.post_id
  from items i
  join profiles p on p.id = i.user_id
  left join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  left join memes me on me.id = i.meme_id
  left join creations cr on cr.id = i.creation_id
  where i.user_id <> auth.uid()
    and not is_blocked_between(auth.uid(), i.user_id)
    and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = i.user_id)
    and (m.id is not null or i.kind in ('meme', 'post'))
  order by i.at desc;
$$;
revoke all on function feed_reposts(integer, timestamptz, boolean) from public, anon;
grant execute on function feed_reposts(integer, timestamptz, boolean) to authenticated;

-- Şikâyet: gönderi de hedef olabilir (yönetici listesi, kaldırma ve itiraz).
create or replace function moderation_target_label(p_type text) returns text
language sql immutable as $$
  select case p_type
    when 'review' then 'Yorumun'
    when 'reply' then 'Cevabın'
    when 'comment' then 'Yorumun'
    when 'meme' then 'Paylaşımın'
    when 'creation' then 'Paylaşımın'
    when 'post' then 'Gönderin'
    else 'İçeriğin' end;
$$;

create or replace function public.admin_reports()
 returns table(id uuid, created_at timestamp with time zone, reason text, target_type text, target_id uuid, reporter text, target_user text, target_username text, review_body text, review_media uuid, report_count integer, meme_image text, meme_text text, ai_status text, ai_reason text)
 language sql
 stable
 set search_path to 'public'
as $function$
  select r.id, r.created_at, r.reason, r.target_type, r.target_id,
         coalesce(rp.display_name, rp.username),
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username, mu.display_name, mu.username,
                  cu.display_name, cu.username, ou.display_name, ou.username, gu.display_name, gu.username),
         coalesce(tu.username, ru.username, mu.username, cu.username, ou.username, gu.username),
         coalesce(rv.body, co.body, cr.title || ' — ' || left(cr.description, 300), gp.body),
         coalesce(rv.media_id, mm.media_id, gp.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url),
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text), ''),
         r.ai_status, r.ai_reason
  from reports r
  join profiles rp on rp.id = r.reporter_id
  left join profiles tu on r.target_type = 'user' and tu.id = r.target_id
  left join reviews rv on r.target_type = 'review' and rv.id = r.target_id
  left join profiles ru on ru.id = rv.user_id
  left join memes mm on r.target_type = 'meme' and mm.id = r.target_id
  left join profiles mu on mu.id = mm.user_id
  left join creations cr on r.target_type = 'creation' and cr.id = r.target_id
  left join profiles cu on cu.id = cr.user_id
  left join comments co on r.target_type = 'comment' and co.id = r.target_id
  left join profiles ou on ou.id = co.user_id
  left join posts gp on r.target_type = 'post' and gp.id = r.target_id
  left join profiles gu on gu.id = gp.user_id
  where is_admin() and r.resolved_at is null
  order by case r.ai_status when 'unsure' then 0 when 'error' then 1 when 'pending' then 2 else 3 end, r.created_at desc
  limit 200;
$function$;

CREATE OR REPLACE FUNCTION public.admin_remove_reported(p_report uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r reports;
  tbl text;
  snap jsonb;
  owner uuid;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into r from reports where id = p_report;
  if r.id is null then raise exception 'Şikâyet bulunamadı'; end if;
  tbl := case r.target_type
    when 'review' then 'reviews' when 'reply' then 'review_replies' when 'comment' then 'comments'
    when 'meme' then 'memes' when 'creation' then 'creations' when 'post' then 'posts' end;
  if tbl is null then raise exception 'Bu şikâyet türünde içerik kaldırılamaz'; end if;

  execute format('select to_jsonb(t) from %I t where id = $1', tbl) into snap using r.target_id;
  if snap is not null then
    owner := (snap->>'user_id')::uuid;
    insert into moderation_log (report_id, target_type, target_id, target_user, action, reason, snapshot, by_admin)
    values (r.id, r.target_type, r.target_id, owner, 'removed', r.reason, snap, true);
    execute format('delete from %I where id = $1', tbl) using r.target_id;
    if is_en(owner) then
      perform notify(owner, null, 'moderation', moderation_target_label(r.target_type, true) || ' was removed',
        'It was removed for violating the community guidelines. Reason: ' || r.reason, null);
    else
      perform notify(owner, null, 'moderation', moderation_target_label(r.target_type) || ' kaldırıldı',
        'Topluluk kurallarına aykırı bulunduğu için kaldırıldı. Neden: ' || r.reason, null);
    end if;
  end if;
  update reports set resolved_at = now(), auto_action = 'removed'
  where target_id = r.target_id and resolved_at is null;
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_decide_appeal(p_id uuid, p_accept boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  a moderation_appeals;
  l moderation_log;
  tbl text;
  note text := nullif(trim(coalesce(p_note, '')), '');
  label text;
  en boolean;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into a from moderation_appeals where id = p_id;
  if a.id is null or a.status <> 'pending' then raise exception 'Bekleyen itiraz bulunamadı'; end if;
  select * into l from moderation_log where id = a.log_id;
  en := is_en(a.user_id);
  label := moderation_target_label(l.target_type, en);

  if p_accept then
    tbl := case l.target_type when 'review' then 'reviews' when 'reply' then 'review_replies'
                              when 'comment' then 'comments' when 'meme' then 'memes'
                              when 'creation' then 'creations' when 'post' then 'posts' end;
    if tbl is null then raise exception 'Bu tür geri yüklenemiyor'; end if;
    perform set_config('momenta.restoring', '1', true);
    if l.action = 'unlinked' then
      update memes set media_id = (l.snapshot->>'media_id')::uuid where id = l.target_id;
    elsif l.action = 'spoiler' then
      execute format('update %I set has_spoiler = false where id = $1', tbl) using l.target_id;
    else
      execute format('insert into %I select * from jsonb_populate_record(null::%I, $1) on conflict (id) do nothing', tbl, tbl)
        using l.snapshot;
    end if;
    perform set_config('momenta.restoring', '', true);
    update moderation_appeals set status = 'accepted', admin_note = note, decided_at = now() where id = p_id;
    if en then
      perform notify(a.user_id, null, 'moderation', 'Your appeal was accepted',
        label || ' has been restored. ' || coalesce(note, 'Sorry for the wrong decision.'), '/appeals');
    else
      perform notify(a.user_id, null, 'moderation', 'İtirazın kabul edildi',
        label || ' geri yüklendi. ' || coalesce(note, 'Hatalı karar için kusura bakma.'), '/appeals');
    end if;
  else
    update moderation_appeals set status = 'rejected', admin_note = note, decided_at = now() where id = p_id;
    if en then
      perform notify(a.user_id, null, 'moderation', 'Your appeal was reviewed',
        'The decision stands. ' || coalesce(note, 'The content was found to violate the community guidelines.'), '/appeals');
    else
      perform notify(a.user_id, null, 'moderation', 'İtirazın incelendi',
        'Karar değişmedi. ' || coalesce(note, 'İçerik topluluk kurallarına aykırı bulundu.'), '/appeals');
    end if;
  end if;
end; $function$;

create or replace function moderation_target_label(p_type text, p_en boolean) returns text
language sql immutable as $$
  select case when not p_en then moderation_target_label(p_type)
    else case p_type
      when 'review' then 'Your review'
      when 'reply' then 'Your reply'
      when 'comment' then 'Your comment'
      when 'meme' then 'Your post'
      when 'creation' then 'Your post'
      when 'post' then 'Your post'
      else 'Your content' end end;
$$;

-- Akış kartlarındaki gönderi yorum sayıları (tek istekte).
create or replace function post_comment_counts(p_ids uuid[])
returns table (id uuid, n int)
language sql stable set search_path = public as $$
  select k.id, (select count(*)::int from comments c where c.target_type = 'post' and c.target_id = k.id)
  from unnest(p_ids[1:200]) as k(id);
$$;
revoke all on function post_comment_counts(uuid[]) from public, anon;
grant execute on function post_comment_counts(uuid[]) to authenticated;
