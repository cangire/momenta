-- Akış'ta Sizden gelenler eserleri ve bağımsız memeler; meme aramasında kişi adı; eser düzenlemede eşitleme.

drop function activity_feed(int, timestamptz);
create function activity_feed(p_limit int default 30, p_before timestamptz default null)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text,
  status library_status, rating smallint, body text, has_spoiler boolean,
  list_id uuid, list_title text, list_count integer, list_covers text[],
  meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind
)
language sql stable security invoker set search_path = public as $$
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
         m.id, m.type, m.title, m.poster_url, i.status, i.rating, i.body, i.has_spoiler,
         i.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = i.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = i.list_id and mm.poster_url is not null order by x.position limit 4) c), '{}') end,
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
$$;
revoke execute on function activity_feed(int, timestamptz) from public, anon;
grant execute on function activity_feed(int, timestamptz) to authenticated;


drop function for_you_feed(int, int);
create function for_you_feed(p_limit int default 30, p_offset int default 0)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text,
  status library_status, rating smallint, body text, has_spoiler boolean,
  list_id uuid, list_title text, list_count integer, list_covers text[],
  meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind,
  reason text
)
language sql stable security invoker set search_path = public as $$
  with me as (select auth.uid() as id),
  excluded as (
    select (select id from me) as id
    union select f.following_id from follows f where f.follower_id = (select id from me)
    union select b.blocked_id from blocks b where b.blocker_id = (select id from me)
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
    where r.created_at > now() - interval '90 days' and r.user_id not in (select id from excluded)
    union all
    select 'library', l.updated_at, l.user_id, l.media_id, l.status, l.rating, null, null, null, null, null
    from user_library l
    where l.updated_at > now() - interval '90 days' and l.rating >= 8 and l.source = 'manual'
      and l.user_id not in (select id from excluded)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null
    from lists li
    where li.is_public and li.created_at > now() - interval '90 days'
      and li.user_id not in (select id from excluded)
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null
    from memes x
    where x.created_at > now() - interval '90 days' and x.user_id not in (select id from excluded)
    union all
    select 'creation', c.created_at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id
    from creations c
    where c.created_at > now() - interval '90 days' and c.user_id not in (select id from excluded)
  ),
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.kind in ('review', 'meme', 'creation') then 0.5 else 0 end) as score
    from items i
    left join neighbours n on n.user_id = i.user_id
  ),
  capped as (
    select s.*, row_number() over (partition by s.user_id order by s.score desc) as nth from scored s
  )
  select c.kind, c.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, c.status, c.rating, c.body, c.has_spoiler,
         c.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = c.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(q.poster_url order by q.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = c.list_id and mm.poster_url is not null order by x.position limit 4) q), '{}') end,
         me2.id, me2.image_url, me2.aspect, me2.top_text, me2.bottom_text,
         cr.id, cr.kind,
         case when c.in_mine then 'Kütüphanende de var'
              when c.overlap is not null then 'Zevkiniz benziyor'
              else 'Toplulukta yeni' end
  from capped c
  join profiles p on p.id = c.user_id
  left join media_items m on m.id = c.media_id
  left join lists li on li.id = c.list_id
  left join memes me2 on me2.id = c.meme_id
  left join creations cr on cr.id = c.creation_id
  where c.nth <= 3 and not is_blocked_between(auth.uid(), c.user_id) and (m.id is not null or c.kind = 'meme')
  order by c.score desc, c.at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0);
$$;
revoke execute on function for_you_feed(int, int) from public, anon;
grant execute on function for_you_feed(int, int) to authenticated;

drop function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text);
create function meme_summaries(
  p_media uuid default null, p_meme uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null, p_popular boolean default false,
  p_query text default null
)
returns table (
  id uuid, created_at timestamptz, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text,
  like_count int, liked_by_me boolean, comment_count int
)
language sql stable security invoker set search_path = public as $$
  with base as (
    select x.*,
           (select count(*)::int from meme_likes k where k.meme_id = x.id) as likes,
           (select count(*)::int from comments c where c.target_type = 'meme' and c.target_id = x.id) as comments_n
    from memes x
    where (p_media is null or x.media_id = p_media)
      and (p_meme is null or x.id = p_meme)
      and (p_user is null or x.user_id = p_user)
      and (p_before is null or x.created_at < p_before)
      and (p_query is null or x.top_text ilike '%' || p_query || '%' or x.bottom_text ilike '%' || p_query || '%'
           or exists (select 1 from media_items mi where mi.id = x.media_id and mi.title ilike '%' || p_query || '%')
           or exists (select 1 from profiles pu where pu.id = x.user_id
                      and (pu.username ilike '%' || p_query || '%' or pu.display_name ilike '%' || p_query || '%')))
  )
  select b.id, b.created_at, b.image_url, b.aspect, b.top_text, b.bottom_text, b.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title,
         b.likes,
         exists (select 1 from meme_likes k where k.meme_id = b.id and k.user_id = auth.uid()),
         b.comments_n
  from base b
  join profiles p on p.id = b.user_id
  left join media_items m on m.id = b.media_id
  order by case when p_popular then b.likes + 2 * b.comments_n else 0 end desc, b.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text) from public, anon;
grant execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text) to authenticated;

-- Eser düzenlenince içerik kaydı (ad, tür, kapak, açıklama, çıkış tarihi) ve takvim olayı güncellenir.
create or replace function creation_sync_media() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.media_id is null then return new; end if;
  update media_items set
    type = creation_media_type(new.kind),
    title = new.title,
    poster_url = new.cover_url,
    year = extract(year from coalesce(new.release_date, new.created_at::date))::int,
    metadata = metadata || jsonb_build_object('overview', left(new.description, 1000), 'release_date', new.release_date),
    updated_at = now()
  where id = new.media_id;
  if new.release_date is distinct from old.release_date then
    delete from media_events where media_id = new.media_id and kind = 'release' and not notified;
    if new.release_date is not null and new.release_date >= current_date then
      insert into media_events (media_id, kind, event_date, label) values (new.media_id, 'release', new.release_date, 'Çıkış')
      on conflict do nothing;
    end if;
  end if;
  return new;
end; $$;
create trigger creations_sync_media after update on creations for each row execute function creation_sync_media();
