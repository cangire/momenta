-- Mesaj silme ve sohbeti kendi listesinden kaldırma.
-- * Mesajı gönderen siler: içerik iki taraftan da gerçekten silinir (kopya tutulmaz), yerinde "silindi" izi kalır.
--   Mesajın bildirimdeki metni de silinir.
-- * Kişi sohbeti yalnızca silenin listesinden kalkar: o ana kadarki mesaj ve öneriler ona görünmez, karşı tarafta durur.

alter table recommendation_messages add column deleted_at timestamptz;
alter table chat_group_messages add column deleted_at timestamptz;

create table conversation_clears (
  user_id uuid not null references profiles on delete cascade,
  other_id uuid not null references profiles on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (user_id, other_id)
);
create index on conversation_clears (other_id);
alter table conversation_clears enable row level security;
-- Yazma yalnızca clear_conversation ile.
create policy "kendi temizlediklerini gör" on conversation_clears for select using (user_id = auth.uid());

create or replace function delete_message(p_id uuid, p_group boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  sent timestamptz;
  link text;
  poll uuid;
begin
  if p_group then
    select created_at, '/group/' || group_id, case when post_type = 'poll' then post_id end into sent, link, poll
    from chat_group_messages where id = p_id and sender_id = me and deleted_at is null for update;
  else
    select created_at, '/recommendation/' || recommendation_id, poll_id into sent, link, poll
    from recommendation_messages where id = p_id and sender_id = me and deleted_at is null for update;
  end if;
  if sent is null then raise exception 'message_not_found'; end if;

  -- Mesaj bir anketse anket de gider.
  delete from polls where id = poll and user_id = me and post_id is null;

  -- Boş mesaj olamaz; eski sürümler silindi izini bu simgeyle gösterir.
  if p_group then
    update chat_group_messages set body = '🚫', has_spoiler = false, meme_id = null, meme = null, media_id = null,
      media = null, gif = null, post_type = null, post_id = null, deleted_at = now()
    where id = p_id;
  else
    update recommendation_messages set body = '🚫', meme_id = null, meme = null, gif = null, poll_id = null,
      deleted_at = now()
    where id = p_id;
  end if;

  -- Bildirim mesajla aynı işlemde yazılır: zamanı mesajınkiyle aynıysa içindeki metin bu mesajdır.
  update notifications n set body = case when is_en(n.user_id) then 'Message deleted' else 'Mesaj silindi' end
  where n.actor_id = me and n.url = link and n.kind in ('message', 'group') and n.created_at = sent;
end; $$;
revoke execute on function delete_message(uuid, boolean) from public, anon;
grant execute on function delete_message(uuid, boolean) to authenticated;

create or replace function clear_conversation(p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not exists (
    select 1 from recommendations where (from_user = me and to_user = p_other) or (from_user = p_other and to_user = me)
  ) then raise exception 'conversation_not_found'; end if;
  insert into conversation_clears (user_id, other_id) values (me, p_other)
  on conflict (user_id, other_id) do update set cleared_at = now();
  -- Zilde kalmasın. Mesajların okundu bilgisine dokunulmaz: karşı taraf "görüldü" görmez.
  update notifications n set read_at = now()
  from recommendations r
  where n.user_id = me and n.read_at is null and n.url = '/recommendation/' || r.id
    and ((r.from_user = me and r.to_user = p_other) or (r.from_user = p_other and r.to_user = me));
end; $$;
revoke execute on function clear_conversation(uuid) from public, anon;
grant execute on function clear_conversation(uuid) to authenticated;

-- Listeler: son mesaj silindiyse işareti, sohbetin temizlenme zamanı; silinen ve temizlenen mesaj okunmamış sayılmaz.
drop function my_groups();
CREATE OR REPLACE FUNCTION public.my_groups()
 RETURNS TABLE(id uuid, name text, role text, media_id uuid, media_type media_type, media_title text, poster_url text, list_id uuid, list_title text, member_count integer, member_avatars text[], last_message text, last_message_at timestamp with time zone, last_sender text, last_spoiler boolean, unread bigint, updated_at timestamp with time zone, last_deleted boolean)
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
           where x.group_id = g.id and x.sender_id <> auth.uid() and x.created_at > me.last_read_at and x.deleted_at is null),
         g.updated_at, lm.deleted_at is not null
  from chat_group_members me
  join chat_groups g on g.id = me.group_id
  left join media_items m on m.id = g.media_id
  left join lists li on li.id = g.list_id
  left join lateral (
    select x.body, x.created_at, coalesce(pr.display_name, pr.username) as sender, x.has_spoiler, x.deleted_at
    from chat_group_messages x join profiles pr on pr.id = x.sender_id
    where x.group_id = g.id order by x.created_at desc limit 1
  ) lm on true
  where me.user_id = auth.uid()
  order by coalesce(lm.created_at, g.updated_at) desc
  limit 200;
$function$;
revoke execute on function my_groups() from public, anon;
grant execute on function my_groups() to authenticated;

drop function my_recommendation_threads();
CREATE OR REPLACE FUNCTION public.my_recommendation_threads()
 RETURNS TABLE(id uuid, direction text, created_at timestamp with time zone, note text, rec_read_at timestamp with time zone, other_id uuid, other_username text, other_display_name text, other_avatar_url text, media_id uuid, media_type media_type, media_title text, poster_url text, media_year integer, list_id uuid, list_title text, list_count integer, list_covers text[], last_message text, last_message_at timestamp with time zone, last_sender_id uuid, unread bigint, last_deleted boolean, cleared_at timestamp with time zone)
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
         lm.body, lm.created_at, lm.sender_id,
         (select count(*) from recommendation_messages x
           where x.recommendation_id = r.id and x.sender_id <> auth.uid() and x.read_at is null
             and x.deleted_at is null and (cl.cleared_at is null or x.created_at > cl.cleared_at)),
         lm.deleted_at is not null, cl.cleared_at
  from recommendations r
  join profiles p on p.id = case when r.to_user = auth.uid() then r.from_user else r.to_user end
  left join conversation_clears cl on cl.user_id = auth.uid() and cl.other_id = p.id
  left join media_items m on m.id = r.media_id
  left join lists li on li.id = r.list_id
  left join lateral (
    select body, created_at, sender_id, deleted_at from recommendation_messages
    where recommendation_id = r.id and (cl.cleared_at is null or created_at > cl.cleared_at) order by created_at desc limit 1
  ) lm on true
  where auth.uid() in (r.from_user, r.to_user)
    and not is_blocked_between(r.from_user, r.to_user)
    and (m.id is not null or li.id is not null)
  order by coalesce(lm.created_at, r.created_at) desc
  limit 200;
$function$;
revoke execute on function my_recommendation_threads() from public, anon;
grant execute on function my_recommendation_threads() to authenticated;
