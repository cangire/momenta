-- Akıştaki bir paylaşımı sohbete gönderme. Mesajda gönderinin kopyası değil yalnızca bağı durur (tür + kimlik):
-- kart her açılışta bakan kişinin yetkisiyle okunur; gönderi silinirse, gizlenirse ya da engel varsa sohbette de
-- açılmaz.

alter table chat_group_messages
  add column if not exists post_type text,
  add column if not exists post_id uuid;
alter table chat_group_messages add constraint chat_group_messages_post_check
  check ((post_type is null) = (post_id is null)
    and (post_type is null or post_type in ('library', 'review', 'meme', 'creation', 'list', 'post')));
alter table chat_group_messages drop constraint chat_group_messages_body_check;
alter table chat_group_messages add constraint chat_group_messages_body_check
  check (char_length(body) <= 2000 and (char_length(body) >= 1 or meme_id is not null or media_id is not null
    or gif is not null or post_id is not null));

CREATE OR REPLACE FUNCTION public.group_message_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m memes; mi media_items;
begin
  new.meme := null;
  new.media := null;
  if new.meme_id is not null then
    select * into m from memes where id = new.meme_id;
    if m.id is null or is_blocked_between(new.sender_id, m.user_id) then
      new.meme_id := null;
    else
      new.meme := jsonb_build_object('id', m.id, 'imageUrl', m.image_url, 'aspect', m.aspect,
        'topText', m.top_text, 'bottomText', m.bottom_text);
    end if;
  end if;
  if new.media_id is not null then
    select * into mi from media_items where id = new.media_id;
    if mi.id is null then
      new.media_id := null;
    else
      new.media := jsonb_build_object('id', mi.id, 'type', mi.type, 'title', mi.title, 'posterUrl', mi.poster_url,
        'year', mi.year);
    end if;
  end if;
  -- Sohbette GIF / çıkartma (KLIPY): yalnızca Klipy medya adresi kabul edilir, alanlar sunucuda yeniden yazılır.
  if new.gif is not null then
    if jsonb_typeof(new.gif) <> 'object'
       or coalesce(new.gif->>'url', '') !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9/_.-]+$'
       or coalesce(new.gif->>'kind', '') not in ('gif', 'sticker') then
      new.gif := null;
    else
      new.gif := jsonb_build_object(
        'kind', new.gif->>'kind',
        'slug', left(coalesce(new.gif->>'slug', ''), 120),
        'url', new.gif->>'url',
        'width', case when coalesce(new.gif->>'width', '') ~ '^[0-9]{1,4}$' then (new.gif->>'width')::int else 1 end,
        'height', case when coalesce(new.gif->>'height', '') ~ '^[0-9]{1,4}$' then (new.gif->>'height')::int else 1 end);
    end if;
  end if;
  if new.meme_id is null and new.media_id is null and new.gif is null and new.post_id is null
     and char_length(coalesce(new.body, '')) = 0 then
    raise exception 'Boş mesaj gönderilemez';
  end if;
  return new;
end; $function$;

-- Gönder: gönderen sohbetin üyesi olmalı ve gönderiyi kendisi görebilmeli. Kütüphane hareketi ve yorum kişi + içerik
-- ile, diğerleri kimlikle bulunur (feed_stats ile aynı).
create or replace function send_post_to_chat(p_group uuid, p_type text, p_id uuid, p_user uuid, p_media uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  tg record;
  msg uuid;
begin
  if auth.uid() is null or not is_group_member(p_group, auth.uid()) then
    raise exception 'Bu sohbete erişimin yok';
  end if;
  select x.id, x.owner into tg from post_target(p_type, p_id, p_user, p_media) x;
  if tg.id is null or not can_see_user(tg.owner) or (p_type = 'post' and not can_see_post(tg.id)) then
    raise exception 'Bu paylaşım artık görünmüyor';
  end if;
  insert into chat_group_messages (group_id, sender_id, body, post_type, post_id)
  values (p_group, auth.uid(), '', p_type, tg.id)
  returning id into msg;
  return msg;
end $$;
revoke execute on function send_post_to_chat(uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function send_post_to_chat(uuid, text, uuid, uuid, uuid) to authenticated;

-- Sohbetteki gönderi kartları: yalnızca bakanın görebildikleri döner; dönmeyen "artık görünmüyor" diye gösterilir.
create or replace function chat_posts(p_items jsonb)
returns table (post_type text, post_id uuid, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text, status library_status, rating smallint,
  title text, body text, has_spoiler boolean, image_url text, meme jsonb)
language sql stable security definer set search_path = public as $$
  with req as (
    select distinct e->>'t' as t, nullif(e->>'id', '')::uuid as id
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 200
  ),
  tg as (
    select r.t, x.id, x.owner from req r cross join lateral post_target(r.t, r.id, null, null) x
    where can_see_user(x.owner) and (r.t <> 'post' or can_see_post(x.id))
  )
  select tg.t, tg.id, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata),
         l.status, l.rating, coalesce(li.title, c.title),
         left(coalesce(r.body, rl.body, g.body, c.description, li.description), 400),
         coalesce(r.has_spoiler, rl.has_spoiler, g.has_spoiler, c.has_spoiler, me.has_spoiler, false),
         coalesce(c.cover_url, li.cover_url),
         case when me.id is not null then jsonb_build_object('id', me.id, 'imageUrl', me.image_url, 'aspect', me.aspect,
           'topText', me.top_text, 'bottomText', me.bottom_text) end
  from tg
  join profiles p on p.id = tg.owner
  left join reviews r on tg.t = 'review' and r.id = tg.id
  left join posts g on tg.t = 'post' and g.id = tg.id
  left join creations c on tg.t = 'creation' and c.id = tg.id
  left join lists li on tg.t = 'list' and li.id = tg.id
  left join memes me on tg.t = 'meme' and me.id = tg.id
  -- Yorum kartında puan da görünsün: aynı kişinin aynı içerikteki kaydı.
  left join user_library l on (tg.t = 'library' and l.id = tg.id)
    or (tg.t = 'review' and l.user_id = r.user_id and l.media_id = r.media_id)
  -- Kütüphane hareketinde kişinin yorumu (akış kartındaki gibi).
  left join reviews rl on tg.t = 'library' and rl.user_id = l.user_id and rl.media_id = l.media_id
  left join media_items m on m.id = coalesce(l.media_id, r.media_id, g.media_id, c.media_id, me.media_id,
    (select i.media_id from list_items i where tg.t = 'list' and i.list_id = tg.id order by i.position limit 1));
$$;
revoke execute on function chat_posts(jsonb) from public, anon;
grant execute on function chat_posts(jsonb) to authenticated;
