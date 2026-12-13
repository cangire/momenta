-- Gizlilik 2. adım: gizli hesap ve takip istekleri.
-- Gizli hesapta takip isteğe dönüşür (follow_user RPC; doğrudan follows insert'i gizli hesaba kapalı). Takipçi
-- olmayanlar yalnızca adı, fotoğrafı ve sayıları görür: kütüphane, eleştiriler, listeler, anlıklar, eserler,
-- gönderiler RLS'te süzülür (akışlar invoker). Gizlilik kapatılınca bekleyen istekler kabul edilir.

alter table profiles add column if not exists is_private boolean not null default false;
-- Herkese açık bilgi (profilde kilit ve "İstek gönder" düğmesi için).
grant select (is_private) on profiles to anon, authenticated;

create table if not exists follow_requests (
  requester_id uuid not null references profiles on delete cascade,
  target_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (requester_id, target_id),
  check (requester_id <> target_id)
);
create index if not exists follow_requests_target on follow_requests (target_id, created_at desc);
alter table follow_requests enable row level security;
create policy "kendi istekleri" on follow_requests for select using (auth.uid() in (requester_id, target_id));
create policy "isteği geri çek ya da reddet" on follow_requests for delete using (auth.uid() in (requester_id, target_id));
revoke insert, update on follow_requests from anon, authenticated;

-- Engellenince bekleyen istekler de silinir.
create or replace function blocks_drop_follow_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from follow_requests
  where (requester_id = new.blocker_id and target_id = new.blocked_id)
     or (requester_id = new.blocked_id and target_id = new.blocker_id);
  return new;
end; $$;
drop trigger if exists blocks_drop_follow_requests on blocks;
create trigger blocks_drop_follow_requests after insert on blocks
  for each row execute function blocks_drop_follow_requests();

-- Bakan (auth.uid()) bu kişinin içeriğini görebilir mi.
create or replace function can_see_user(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_blocked_between(auth.uid(), p_user)
    and (p_user = auth.uid()
      or not coalesce((select is_private from profiles where id = p_user), false)
      or exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = p_user));
$$;
revoke execute on function can_see_user(uuid) from public;
grant execute on function can_see_user(uuid) to anon, authenticated;

-- Takip: gizli hesaba doğrudan takip yok (eski sürümler istek gönderemez, hata alır).
drop policy if exists "takip et" on follows;
create policy "takip et" on follows for insert with check (
  auth.uid() = follower_id
  and not is_blocked_between(follower_id, following_id)
  and not coalesce((select p.is_private from profiles p where p.id = following_id), false)
);

-- Takip et ya da istek gönder: 'following' | 'requested'.
create or replace function follow_user(p_target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  if p_target = me then raise exception 'Kendini takip edemezsin'; end if;
  if is_blocked_between(me, p_target) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if exists (select 1 from follows where follower_id = me and following_id = p_target) then return 'following'; end if;
  if not coalesce((select is_private from profiles where id = p_target), false) then
    insert into follows (follower_id, following_id) values (me, p_target) on conflict do nothing;
    return 'following';
  end if;
  if (select count(*) from follow_requests where requester_id = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Çok hızlı; biraz sonra tekrar dene';
  end if;
  insert into follow_requests (requester_id, target_id) values (me, p_target) on conflict do nothing;
  if found then
    perform notify(p_target, me, 'follow',
      display_name_of(me) || case when is_en(p_target) then ' wants to follow you' else ' seni takip etmek istiyor' end,
      case when is_en(p_target) then 'Tap to review the request' else 'İsteği görmek için dokun' end,
      '/follow-requests');
  end if;
  return 'requested';
end; $$;
revoke execute on function follow_user(uuid) from public, anon;
grant execute on function follow_user(uuid) to authenticated;

-- İsteği kabul et / reddet (yalnızca hedef).
create or replace function respond_follow_request(p_requester uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  delete from follow_requests where requester_id = p_requester and target_id = me;
  if not found or not p_accept then return; end if;
  if is_blocked_between(me, p_requester) then return; end if;
  insert into follows (follower_id, following_id) values (p_requester, me) on conflict do nothing;
  perform notify(p_requester, me, 'follow',
    display_name_of(me) || case when is_en(p_requester) then ' accepted your follow request' else ' takip isteğini kabul etti' end,
    '', '/user/' || (select username from profiles where id = me));
end; $$;
revoke execute on function respond_follow_request(uuid, boolean) from public, anon;
grant execute on function respond_follow_request(uuid, boolean) to authenticated;

-- Bana gelen istekler.
create or replace function my_follow_requests()
returns table (id uuid, username text, display_name text, avatar_url text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url, r.created_at
  from follow_requests r join profiles p on p.id = r.requester_id
  where r.target_id = auth.uid()
  order by r.created_at desc
  limit 500;
$$;
revoke execute on function my_follow_requests() from public, anon;
grant execute on function my_follow_requests() to authenticated;

-- Gizli hesap aç/kapat; kapatınca bekleyen istekler kabul edilir.
create or replace function set_private_account(p_private boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  update profiles set is_private = p_private where id = me;
  if not p_private then
    insert into follows (follower_id, following_id)
    select r.requester_id, me from follow_requests r
    where r.target_id = me and not is_blocked_between(me, r.requester_id)
    on conflict do nothing;
    delete from follow_requests where target_id = me;
  end if;
end; $$;
revoke execute on function set_private_account(boolean) from public, anon;
grant execute on function set_private_account(boolean) to authenticated;

-- İçerik görünürlüğü (RLS).
drop policy if exists "kütüphaneler okunabilir" on user_library;
create policy "kütüphaneler okunabilir" on user_library for select using (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid()));

drop policy if exists "yorumlar okunabilir" on reviews;
create policy "yorumlar okunabilir" on reviews for select using (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid()));

drop policy if exists "listeleri gör" on lists;
create policy "listeleri gör" on lists for select
  using (user_id = auth.uid()
    or (is_public and not is_blocked_between(auth.uid(), user_id) and (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid())))
    or list_shared_with_me(id));

create or replace function can_see_list(p_list uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from lists l
    where l.id = p_list
      and (l.user_id = auth.uid()
        or (l.is_public and can_see_user(l.user_id))
        or exists (select 1 from list_shares s where s.list_id = l.id and s.user_id = auth.uid()))
  );
$$;

drop policy if exists "memeler görünür" on memes;
create policy "memeler görünür" on memes for select
  using (not is_blocked_between(auth.uid(), user_id) and (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid())));

drop policy if exists "eserler görünür" on creations;
create policy "eserler görünür" on creations for select
  using (not is_blocked_between(auth.uid(), user_id) and (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid())));

drop policy if exists "güncellemeler görünür" on creation_updates;
create policy "güncellemeler görünür" on creation_updates for select
  using (not is_blocked_between(auth.uid(), user_id) and (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid())));

drop policy if exists "gönderiler görünür" on posts;
create policy "gönderiler görünür" on posts for select using (
  not is_blocked_between(auth.uid(), user_id)
  and (user_id = auth.uid()
    or user_id not in (select id from profiles where is_private)
    or user_id in (select following_id from follows where follower_id = auth.uid()))
  and (not followers_only or user_id = auth.uid()
       or exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = posts.user_id))
);

create or replace function can_see_post(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from posts g
    where g.id = p_id
      and can_see_user(g.user_id)
      and (not g.followers_only or g.user_id = auth.uid()
           or exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = g.user_id))
  );
$$;

-- Yorum: gizli hesabın içeriğine yalnızca takipçileri yazabilir.
create or replace function comment_allowed(p_commenter uuid, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_commenter = p_owner
    or exists (select 1 from follows f where f.follower_id = p_commenter and f.following_id = p_owner)
    or coalesce((select comment_permission = 'everyone' and not is_private from profiles where id = p_owner), true);
$$;

-- Gizli hesabın içeriği yeniden gönderilemez (takipçisi olmayanlara gösterilmesin).
create or replace function set_repost_private_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select x.owner into owner from post_target(new.target_type, new.target_id, null, null) x;
  if owner is not null and coalesce((select is_private from profiles where id = owner), false) then
    raise exception 'Gizli hesabın paylaşımları yeniden gönderilemez';
  end if;
  return new;
end; $$;
drop trigger if exists reposts_private_guard on reposts;
create trigger reposts_private_guard before insert on reposts
  for each row execute function set_repost_private_guard();

-- Kendi ayarın.
drop function if exists my_profile_private();
create function my_profile_private()
returns table (country text, hidden_types text[], muted_push text[], hide_read_receipts boolean, locale text,
               comment_permission text, is_private boolean)
language sql stable security definer set search_path = public as $$
  select p.country, p.hidden_types, p.muted_push, p.hide_read_receipts, p.locale, p.comment_permission, p.is_private
  from profiles p
  where p.id = auth.uid();
$$;
revoke execute on function my_profile_private() from public, anon;
grant execute on function my_profile_private() to authenticated;

-- Web paylaşım önizlemesi: gizli hesabın içeriği takipçi olmayana dönmez.
create or replace function share_preview(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if p_kind = 'user' then
    select jsonb_build_object(
      'kind', 'user', 'username', p.username, 'name', coalesce(p.display_name, p.username),
      'avatarUrl', p.avatar_url,
      'followers', (select count(*) from follows f where f.following_id = p.id),
      'private', p.is_private and not can_see_user(p.id),
      'library', case when can_see_user(p.id) then (select count(*) from user_library l where l.user_id = p.id) end,
      'covers', case when not can_see_user(p.id) then '[]'::jsonb else coalesce((select jsonb_agg(x.poster_url) from (
        select m.poster_url from user_library l join media_items m on m.id = l.media_id
        where l.user_id = p.id and m.poster_url is not null and coalesce(l.rating, 0) >= 8
        order by l.updated_at desc limit 6) x), '[]'::jsonb) end
    ) into r from profiles p where lower(p.username) = lower(p_id) and share_user_ok(p.id);
  elsif p_kind = 'list' then
    select jsonb_build_object(
      'kind', 'list', 'title', li.title, 'description', li.description, 'coverUrl', li.cover_url,
      'owner', coalesce(p.display_name, p.username), 'username', p.username,
      'count', (select count(*) from list_items i where i.list_id = li.id),
      'items', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'posterUrl', x.poster_url, 'type', x.type))
        from (select m.title, m.poster_url, m.type from list_items i join media_items m on m.id = i.media_id
              where i.list_id = li.id order by i.position limit 12) x), '[]'::jsonb)
    ) into r from lists li join profiles p on p.id = li.user_id
    where li.id::text = p_id and li.is_public
      and share_user_ok(li.user_id) and can_see_user(li.user_id);
  elsif p_kind = 'creation' then
    select jsonb_build_object(
      'kind', 'creation', 'title', c.title, 'creationKind', c.kind, 'description', left(c.description, 500),
      'coverUrl', c.cover_url, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'likes', (select count(*) from creation_likes k where k.creation_id = c.id)
    ) into r from creations c join profiles p on p.id = c.user_id
    where c.id::text = p_id and share_user_ok(c.user_id) and can_see_user(c.user_id);
  elsif p_kind = 'meme' then
    select jsonb_build_object(
      'kind', 'meme', 'imageUrl', x.image_url, 'aspect', x.aspect, 'topText', x.top_text,
      'bottomText', x.bottom_text, 'isClip', (x.clip_youtube_id is not null or x.video_url is not null),
      'hasSpoiler', x.has_spoiler, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'mediaTitle', m.title
    ) into r from memes x join profiles p on p.id = x.user_id left join media_items m on m.id = x.media_id
    where x.id::text = p_id and share_user_ok(x.user_id) and can_see_user(x.user_id);
  end if;
  return r;
end; $$;
revoke execute on function share_preview(text, text) from public;
grant execute on function share_preview(text, text) to anon, authenticated;
