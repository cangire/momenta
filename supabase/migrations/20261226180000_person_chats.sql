-- Öneri olmadan kişi sohbeti ve akıştaki paylaşımı kişiye gönderme.
-- * Kişi sohbeti recommendations satırına bağlı; içeriği de listesi de olmayan satır "düz sohbet"tir (iki kişi arasında
--   en çok bir tane). Öneri sayılmaz, bildirimi gitmez; yalnızca start_chat / send_post_to_person açar.
-- * Paylaşımın kopyası değil bağı gider (chat_posts gibi); kart bakanın yetkisiyle açılır.

alter table recommendations drop constraint recommendations_one_target;
alter table recommendations add constraint recommendations_one_target check (num_nonnulls(media_id, list_id) <= 1);
create unique index recommendations_plain_chat on recommendations (least(from_user, to_user), greatest(from_user, to_user))
  where media_id is null and list_id is null;
create policy "düz sohbet yalnızca start_chat ile" on recommendations as restrictive for insert
  with check (media_id is not null or list_id is not null);

drop trigger recommendations_notify on recommendations;
create trigger recommendations_notify after insert on recommendations for each row
  when (new.media_id is not null or new.list_id is not null) execute function on_recommendation_notify();

-- Kişiyle sohbetin satırı. p_plain: önce düz sohbet (yoksa açılır); değilse var olan bir öneri de olur.
-- Yeni sohbet yalnızca karşılıklı takipleşenler arasında; eskisi takip bitse de sürer (mesaj gönderme kuralı gibi).
create or replace function person_chat(p_me uuid, p_other uuid, p_plain boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  chat uuid;
  old uuid;
begin
  if p_me is null or p_other is null or p_me = p_other or is_blocked_between(p_me, p_other) then
    raise exception 'chat_not_allowed';
  end if;
  select id into chat from recommendations
  where media_id is null and list_id is null
    and least(from_user, to_user) = least(p_me, p_other) and greatest(from_user, to_user) = greatest(p_me, p_other);
  if chat is not null then return chat; end if;

  -- Liste önerisi burada sayılmaz: liste gizlenmişse sohbet listesinde görünmez.
  select id into old from recommendations
  where media_id is not null
    and ((from_user = p_me and to_user = p_other) or (from_user = p_other and to_user = p_me))
  order by created_at desc limit 1;
  if old is not null and (not p_plain or not is_mutual_follow(p_me, p_other)) then return old; end if;
  if not is_mutual_follow(p_me, p_other) then raise exception 'chat_not_allowed'; end if;

  -- read_at dolu: karşı tarafta okunmamış öneri sayılmasın.
  insert into recommendations (from_user, to_user, read_at) values (p_me, p_other, now())
  on conflict do nothing returning id into chat;
  if chat is null then
    select id into chat from recommendations
    where media_id is null and list_id is null
      and least(from_user, to_user) = least(p_me, p_other) and greatest(from_user, to_user) = greatest(p_me, p_other);
  end if;
  return chat;
end; $$;
revoke execute on function person_chat(uuid, uuid, boolean) from public, anon, authenticated;

create or replace function start_chat(p_other uuid) returns uuid
language sql security definer set search_path = public as $$
  select person_chat(auth.uid(), p_other, false);
$$;
revoke execute on function start_chat(uuid) from public, anon;
grant execute on function start_chat(uuid) to authenticated;

alter table recommendation_messages add column post_type text, add column post_id uuid;
alter table recommendation_messages add constraint recommendation_messages_post_check
  check ((post_type is null) = (post_id is null)
    and (post_type is null or post_type in ('library', 'review', 'meme', 'creation', 'list', 'post')));

-- Boş mesaj olamaz: metin yerine bu simge yazılır, eski sürümler onu gösterir.
create or replace function send_post_to_person(p_to uuid, p_type text, p_id uuid, p_user uuid, p_media uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  tg record;
  chat uuid;
begin
  if auth.uid() is null then raise exception 'chat_not_allowed'; end if;
  select x.id, x.owner into tg from post_target(p_type, p_id, p_user, p_media) x;
  if tg.id is null or not can_see_user(tg.owner) or (p_type = 'post' and not can_see_post(tg.id)) then
    raise exception 'Bu paylaşım artık görünmüyor';
  end if;
  chat := person_chat(auth.uid(), p_to, true);
  insert into recommendation_messages (recommendation_id, sender_id, body, post_type, post_id)
  values (chat, auth.uid(), '🔗', p_type, tg.id);
  return chat;
end; $$;
revoke execute on function send_post_to_person(uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function send_post_to_person(uuid, text, uuid, uuid, uuid) to authenticated;

-- Silinen / kaldırılan mesajda paylaşımın bağı da kalmaz.
create or replace function clear_message_post() returns trigger
language plpgsql set search_path = public as $$
begin
  new.post_type := null;
  new.post_id := null;
  return new;
end; $$;
revoke execute on function clear_message_post() from public, anon, authenticated;
create trigger clear_post before update of deleted_at on recommendation_messages for each row
  when (new.deleted_at is not null) execute function clear_message_post();

-- Bildirimde simge yerine "bir içerik paylaştı".
create or replace function message_preview(p_body text, p_meme jsonb) returns text
language sql immutable set search_path = public as $$
  select case
    when coalesce(p_body, '') not in ('', '🔗') then p_body
    when p_meme->>'kind' = 'sticker' then '🩷 çıkartma gönderdi'
    when p_meme is not null then '🎞️ GIF gönderdi'
    else '🎬 bir içerik paylaştı' end;
$$;
create or replace function message_preview(p_body text, p_meme jsonb, p_en boolean) returns text
language sql immutable set search_path = public as $$
  select case when not p_en then message_preview(p_body, p_meme)
    when coalesce(p_body, '') not in ('', '🔗') then p_body
    when p_meme->>'kind' = 'sticker' then '🩷 sent a sticker'
    when p_meme is not null then '🎞️ sent a GIF'
    else '🎬 shared something' end;
$$;

-- Düz sohbetler de listede (gerisi aynı).
CREATE OR REPLACE FUNCTION public.my_recommendation_threads()
 RETURNS TABLE(id uuid, direction text, created_at timestamp with time zone, note text, rec_read_at timestamp with time zone, other_id uuid, other_username text, other_display_name text, other_avatar_url text, media_id uuid, media_type media_type, media_title text, poster_url text, media_year integer, list_id uuid, list_title text, list_count integer, list_covers text[], last_message text, last_message_at timestamp with time zone, last_sender_id uuid, unread bigint, last_deleted boolean, cleared_at timestamp with time zone, last_reported boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select r.id,
         case when r.to_user = auth.uid() then 'received' else 'sent' end,
         r.created_at, r.note,
         case when r.created_at <= cl.cleared_at then coalesce(r.read_at, cl.cleared_at) else r.read_at end,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), m.year,
         li.id, li.title,
         (select count(*)::int from list_items x where x.list_id = li.id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(mm.poster_url, mm.metadata) as poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = li.id and loc_poster(mm.poster_url, mm.metadata) is not null order by x.position limit 4) c), '{}') end,
         case when lm.reported then '🚫' else lm.body end, lm.created_at, lm.sender_id,
         (select count(*) from recommendation_messages x
           where x.recommendation_id = r.id and x.sender_id <> auth.uid() and x.read_at is null
             and x.deleted_at is null and (cl.cleared_at is null or x.created_at > cl.cleared_at)),
         lm.deleted_at is not null, cl.cleared_at, coalesce(lm.reported, false)
  from recommendations r
  join profiles p on p.id = case when r.to_user = auth.uid() then r.from_user else r.to_user end
  left join conversation_clears cl on cl.user_id = auth.uid() and cl.other_id = p.id
  left join media_items m on m.id = r.media_id
  left join lists li on li.id = r.list_id
  left join lateral (
    select body, created_at, sender_id, deleted_at, id in (select my_reported_messages()) as reported from recommendation_messages
    where recommendation_id = r.id and (cl.cleared_at is null or created_at > cl.cleared_at) order by created_at desc limit 1
  ) lm on true
  where auth.uid() in (r.from_user, r.to_user)
    and not is_blocked_between(r.from_user, r.to_user)
    and (m.id is not null or li.id is not null or (r.media_id is null and r.list_id is null))
  order by coalesce(lm.created_at, r.created_at) desc
  limit 200;
$function$;
