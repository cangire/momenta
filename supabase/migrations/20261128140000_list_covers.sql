-- Liste kapak fotoğrafı: yüklenirse kolaj yerine o gösterilir (profil, akış, öneri kutusu, liste sayfası).

alter table lists add column cover_url text check (char_length(cover_url) <= 500);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('list-covers', 'list-covers', true, 3 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "liste kapağı yükle (kendi klasörü)" on storage.objects for insert to authenticated
  with check (bucket_id = 'list-covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "liste kapağı güncelle (kendi klasörü)" on storage.objects for update to authenticated
  using (bucket_id = 'list-covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "liste kapağı sil (kendi klasörü)" on storage.objects for delete to authenticated
  using (bucket_id = 'list-covers' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function list_summaries(p_user uuid default null, p_list uuid default null)
returns table (
  id uuid,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  title text,
  description text,
  is_public boolean,
  updated_at timestamptz,
  item_count integer,
  like_count integer,
  liked_by_me boolean,
  covers text[],
  types media_type[]
)
language sql
stable
security invoker
set search_path = public
as $$
  select l.id, l.user_id, p.username, p.display_name, p.avatar_url, l.title, l.description, l.is_public, l.updated_at,
         (select count(*)::int from list_items i where i.list_id = l.id),
         (select count(*)::int from list_likes k where k.list_id = l.id),
         exists (select 1 from list_likes k where k.list_id = l.id and k.user_id = auth.uid()),
         case when l.cover_url is not null then array[l.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select m.poster_url, i.position from list_items i join media_items m on m.id = i.media_id
           where i.list_id = l.id and m.poster_url is not null order by i.position limit 4) c), '{}') end,
         coalesce((select array_agg(distinct m.type) from list_items i join media_items m on m.id = i.media_id
           where i.list_id = l.id), '{}')
  from lists l
  join profiles p on p.id = l.user_id
  where (p_user is null or l.user_id = p_user)
    and (p_list is null or l.id = p_list)
  order by l.updated_at desc
  limit 100;
$$;

create or replace function activity_feed(p_limit int default 30, p_before timestamptz default null)
returns table (
  kind text,
  at timestamptz,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  media_id uuid,
  media_type media_type,
  media_title text,
  poster_url text,
  status library_status,
  rating smallint,
  body text,
  has_spoiler boolean,
  list_id uuid,
  list_title text,
  list_count integer,
  list_covers text[]
)
language sql
stable
security invoker
set search_path = public
as $$
  with following as (
    select f.following_id as id
    from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
  ),
  items as (
    select 'library'::text as kind, l.updated_at as at, l.user_id, l.media_id, l.status, l.rating,
           null::text as body, null::boolean as has_spoiler, null::uuid as list_id
    from user_library l
    where l.user_id in (select id from following) and l.source = 'manual'
    union all
    select 'review', r.created_at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null
    from reviews r
    where r.user_id in (select id from following)
    union all
    -- Liste: kapak olarak ilk öğenin içeriği kullanılır.
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id
    from lists li
    where li.user_id in (select id from following) and li.is_public
      and exists (select 1 from list_items i where i.list_id = li.id)
  )
  select i.kind, i.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, i.status, i.rating, i.body, i.has_spoiler,
         i.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = i.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = i.list_id and mm.poster_url is not null order by x.position limit 4) c), '{}') end
  from items i
  join profiles p on p.id = i.user_id
  join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  where p_before is null or i.at < p_before
  order by i.at desc
  limit least(p_limit, 100);
$$;

create or replace function my_recommendation_threads()
returns table (
  id uuid,
  direction text,
  created_at timestamptz,
  note text,
  rec_read_at timestamptz,
  other_id uuid,
  other_username text,
  other_display_name text,
  other_avatar_url text,
  media_id uuid,
  media_type media_type,
  media_title text,
  poster_url text,
  media_year int,
  list_id uuid,
  list_title text,
  list_count int,
  list_covers text[],
  last_message text,
  last_message_at timestamptz,
  last_sender_id uuid,
  unread bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select r.id,
         case when r.to_user = auth.uid() then 'received' else 'sent' end,
         r.created_at, r.note, r.read_at,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, m.year,
         li.id, li.title,
         (select count(*)::int from list_items x where x.list_id = li.id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = li.id and mm.poster_url is not null order by x.position limit 4) c), '{}') end,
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
$$;
