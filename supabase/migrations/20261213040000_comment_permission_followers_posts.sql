-- Gizlilik 1. adım:
-- 1) Yorum izni: "herkes" ya da "takipçilerim". Gönderi, anlık, eser ve kütüphane yorumları community
--    fonksiyonunda, eleştiri cevapları RLS'te denetlenir. Sütun başkalarına kapalı (sütun bazlı grant'lerde yok);
--    sahibi my_profile_private ile okur, set_comment_permission ile değiştirir.
-- 2) Yalnızca takipçilere açık gönderi: takip etmeyenler göremez (akışlar invoker olduğu için RLS'ten süzülür),
--    yeniden paylaşılamaz; beğeni ve yorum da yalnızca görebilenlere.

alter table profiles add column if not exists comment_permission text not null default 'everyone'
  check (comment_permission in ('everyone', 'followers'));

alter table posts add column if not exists followers_only boolean not null default false;

-- Bakan (auth.uid()) bu gönderiyi görebilir mi: sahibi, ya da gönderi herkese açık, ya da sahibini takip ediyor.
create or replace function can_see_post(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from posts g
    where g.id = p_id
      and not is_blocked_between(auth.uid(), g.user_id)
      and (not g.followers_only or g.user_id = auth.uid()
           or exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = g.user_id))
  );
$$;
revoke execute on function can_see_post(uuid) from public, anon;
grant execute on function can_see_post(uuid) to authenticated;

drop policy if exists "gönderiler görünür" on posts;
create policy "gönderiler görünür" on posts for select using (
  not is_blocked_between(auth.uid(), user_id)
  and (not followers_only or user_id = auth.uid()
       or exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = posts.user_id))
);

-- Kilitli gönderinin yorumları da yalnızca gönderiyi görebilenlere.
drop policy if exists "yorumlar görünür" on comments;
create policy "yorumlar görünür" on comments for select using (
  not is_blocked_between(auth.uid(), user_id)
  and (target_type <> 'post' or can_see_post(target_id))
);

-- Yorum yazabilir mi: içeriğin sahibi kendisi, ya da sahibi herkese açık, ya da sahibini takip ediyor.
create or replace function comment_allowed(p_commenter uuid, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_commenter = p_owner
    or coalesce((select comment_permission from profiles where id = p_owner), 'everyone') = 'everyone'
    or exists (select 1 from follows f where f.follower_id = p_commenter and f.following_id = p_owner);
$$;
revoke execute on function comment_allowed(uuid, uuid) from public, anon, authenticated;
grant execute on function comment_allowed(uuid, uuid) to service_role;

-- Uygulama yorum kutusunu göstermeden önce sorar (yalnızca kendi adına; başkalarının ayarı sorgulanamaz).
create or replace function can_comment_on(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and comment_allowed(auth.uid(), p_owner);
$$;
revoke execute on function can_comment_on(uuid) from public, anon;
grant execute on function can_comment_on(uuid) to authenticated;

create or replace function set_comment_permission(p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_value not in ('everyone', 'followers') then raise exception 'Geçersiz seçim'; end if;
  update profiles set comment_permission = p_value where id = auth.uid();
end; $$;
revoke execute on function set_comment_permission(text) from public, anon;
grant execute on function set_comment_permission(text) to authenticated;

drop function if exists my_profile_private();
create function my_profile_private()
returns table (country text, hidden_types text[], muted_push text[], hide_read_receipts boolean, locale text,
               comment_permission text)
language sql stable security definer set search_path = public as $$
  select p.country, p.hidden_types, p.muted_push, p.hide_read_receipts, p.locale, p.comment_permission
  from profiles p
  where p.id = auth.uid();
$$;
revoke execute on function my_profile_private() from public, anon;
grant execute on function my_profile_private() to authenticated;

-- Eleştiri cevapları istemciden doğrudan yazılır: izin RLS'te.
drop policy if exists "cevap yaz" on review_replies;
create policy "cevap yaz" on review_replies for insert with check (
  auth.uid() = user_id
  and not is_blocked_between(user_id, (select r.user_id from reviews r where r.id = review_id))
  and can_comment_on((select r.user_id from reviews r where r.id = review_id))
);

-- Beğeni: kilitli gönderiyi göremeyen beğenemez.
create or replace function set_post_like(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if p_on and is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if p_on and p_type = 'post' and not can_see_post(tg.id) then raise exception 'Bulunamadı'; end if;
  if p_type = 'library' then
    if not p_on then
      delete from library_likes where library_id = tg.id and user_id = me;
      return;
    end if;
    insert into library_likes (library_id, user_id) values (tg.id, me) on conflict do nothing;
    if found then
      perform notify(tg.owner, me, 'like',
        display_name_of(me) || case when is_en(tg.owner) then ' liked your activity' else ' hareketini beğendi' end,
        coalesce((select loc_title(m.title, m.metadata) from user_library l join media_items m on m.id = l.media_id where l.id = tg.id), ''),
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
        coalesce((select left(body, 120) from posts where id = tg.id), ''),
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

-- Yeniden paylaşım: kilitli gönderi paylaşılamaz (kaldırmak her zaman serbest).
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
  if p_type = 'post' and (select followers_only from posts where id = tg.id) then
    raise exception 'Bu gönderi yalnızca takipçilere açık; yeniden paylaşılamaz';
  end if;
  if (select count(*) from reposts where user_id = me and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Çok hızlı; biraz sonra tekrar dene';
  end if;
  insert into reposts (user_id, target_type, target_id) values (me, p_type, tg.id) on conflict do nothing;
  if found then
    perform notify(tg.owner, me, 'repost',
      display_name_of(me) || case when is_en(tg.owner) then ' reposted your post' else ' gönderini yeniden gönderdi' end,
      coalesce(case p_type
        when 'post' then (select left(g.body, 120) from posts g where g.id = tg.id)
        when 'creation' then (select c.title from creations c where c.id = tg.id)
        when 'list' then (select li.title from lists li where li.id = tg.id)
        when 'meme' then (select coalesce(m.top_text, m.bottom_text) from memes m where m.id = tg.id)
        when 'library' then (select loc_title(mi.title, mi.metadata) from user_library l join media_items mi on mi.id = l.media_id where l.id = tg.id)
        when 'review' then (select left(r.body, 120) from reviews r where r.id = tg.id)
      end, ''),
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

-- Kart sayaçları: kilitli gönderi için "locked" (yeniden paylaşım düğmesi kapalı); göremediği gönderi dönmez.
drop function if exists feed_stats(jsonb);
create function feed_stats(p_items jsonb)
returns table (k text, likes int, liked boolean, reposts int, reposted boolean, locked boolean)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 200
  ),
  tg as (
    select r.k, r.t, x.id from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
    where r.t <> 'post' or can_see_post(x.id)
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
         exists (select 1 from reposts p where p.target_type = tg.t and p.target_id = tg.id and p.user_id = auth.uid()),
         tg.t = 'post' and coalesce((select g.followers_only from posts g where g.id = tg.id), false)
  from tg;
$$;
revoke all on function feed_stats(jsonb) from public, anon;
grant execute on function feed_stats(jsonb) to authenticated;
