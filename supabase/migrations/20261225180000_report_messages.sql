-- Mesaj şikâyeti ve gönderene yaptırım.
-- * Şikâyet eden mesajı artık görmez ("Şikâyet edildi"); gönderen bir şey fark etmez. Grup mesajı diğer üyelere yönetici
--   karar verene kadar görünür.
-- * İncelenebilsin diye yalnızca şikâyet edilen mesajın kopyası alınır (gönderen sonradan silse de); en fazla 30 gün durur.
-- * Yapay zekâ yalnızca not düşer. Karar yöneticinin: uyarı, 7 gün mesaj kısıtlaması, grup mesajını kaldırma.

alter table reports drop constraint if exists reports_target_type_check;
alter table reports add constraint reports_target_type_check
  check (target_type in ('user', 'review', 'reply', 'meme', 'creation', 'comment', 'post', 'poll', 'message', 'group_message'));
create index on reports (reporter_id, target_id);
-- Mesaj şikâyeti yalnızca report_message ile (orada mesajı görebildiği denetlenir).
create policy "mesaj şikâyeti fonksiyonla" on reports as restrictive for insert
  with check (target_type not in ('message', 'group_message'));

create table reported_messages (
  report_id uuid primary key references reports on delete cascade,
  sender_id uuid not null references profiles on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create index on reported_messages (sender_id);
create index on reported_messages (created_at);
alter table reported_messages enable row level security;
create policy "yönetici şikâyet edilen mesajı görür" on reported_messages for select using (is_admin());
select cron.schedule('reported-messages-purge', '35 3 * * *',
  $$ delete from reported_messages where created_at < now() - interval '30 days'; $$);

create or replace function my_reported_messages() returns setof uuid
language sql stable security definer set search_path = public as $$
  select target_id from reports where reporter_id = auth.uid() and target_type in ('message', 'group_message');
$$;
revoke execute on function my_reported_messages() from public, anon;
grant execute on function my_reported_messages() to authenticated;

create or replace function report_message(p_id uuid, p_group boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  kind text := case when p_group then 'group_message' else 'message' end;
  sender uuid;
  sent timestamptz;
  link text;
  poll uuid;
  snap jsonb;
  rid uuid;
begin
  if p_group then
    select m.sender_id, m.created_at, '/group/' || m.group_id, case when m.post_type = 'poll' then m.post_id end,
           jsonb_build_object('body', m.body, 'meme', m.meme, 'gif', m.gif, 'media', m.media, 'sent_at', m.created_at)
      into sender, sent, link, poll, snap
    from chat_group_messages m
    where m.id = p_id and m.sender_id <> me and m.deleted_at is null and is_group_member(m.group_id, me);
  else
    select m.sender_id, m.created_at, '/recommendation/' || m.recommendation_id, m.poll_id,
           jsonb_build_object('body', m.body, 'meme', m.meme, 'gif', m.gif, 'sent_at', m.created_at)
      into sender, sent, link, poll, snap
    from recommendation_messages m
    where m.id = p_id and m.sender_id <> me and m.deleted_at is null and is_recommendation_participant(m.recommendation_id, me);
  end if;
  if sender is null then raise exception 'message_not_found'; end if;
  if exists (select 1 from reports where reporter_id = me and target_type = kind and target_id = p_id) then return; end if;

  if poll is not null then
    snap := snap || jsonb_build_object('poll', (
      select concat_ws(' / ', p.body, (select string_agg(mi.title, ', ') from media_items mi where mi.id = any (p.media_ids)))
      from polls p where p.id = poll));
  end if;
  insert into reports (reporter_id, target_type, target_id, reason) values (me, kind, p_id, left(p_reason, 500)) returning id into rid;
  insert into reported_messages (report_id, sender_id, snapshot) values (rid, sender, snap);
  -- Şikâyet edenin bildirimindeki metin de kalkar (bildirim mesajla aynı işlemde yazılır, zamanı aynıdır).
  update notifications n set body = case when is_en(me) then 'Message reported' else 'Mesaj şikâyet edildi' end
  where n.user_id = me and n.actor_id = sender and n.url = link and n.kind in ('message', 'group') and n.created_at = sent;
end; $$;
revoke execute on function report_message(uuid, boolean, text) from public, anon;
grant execute on function report_message(uuid, boolean, text) to authenticated;

-- Mesaj kısıtlaması: süre dolana kadar kişi ve grup mesajı, öneri ve sohbet anketi gönderilemez.
create table message_mutes (
  user_id uuid primary key references profiles on delete cascade,
  until timestamptz not null,
  created_at timestamptz not null default now()
);
alter table message_mutes enable row level security;
create policy "kendi kısıtını gör" on message_mutes for select using (user_id = auth.uid() or is_admin());

create or replace function check_message_mute() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from message_mutes
    where user_id = coalesce(to_jsonb(new)->>'sender_id', to_jsonb(new)->>'from_user')::uuid and until > now()
  ) then raise exception 'messaging_restricted'; end if;
  return new;
end; $$;
revoke all on function check_message_mute() from public, anon, authenticated;
create trigger message_mute before insert on recommendation_messages for each row execute function check_message_mute();
create trigger message_mute before insert on chat_group_messages for each row execute function check_message_mute();
create trigger message_mute before insert on recommendations for each row execute function check_message_mute();

-- Yönetici kararı. Bildirim hangi mesaj ya da kim şikâyet etti demez.
alter table moderation_log drop constraint moderation_log_action_check;
alter table moderation_log add constraint moderation_log_action_check
  check (action in ('removed', 'spoiler', 'unlinked', 'warned', 'muted'));

create or replace function admin_sanction(p_report uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r reports;
  who uuid;
  en boolean;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_action is null or p_action not in ('warn', 'mute') then raise exception 'Geçersiz işlem'; end if;
  select * into r from reports where id = p_report and resolved_at is null;
  if r.id is null then raise exception 'Şikâyet bulunamadı'; end if;
  who := case when r.target_type = 'user' then r.target_id
              else (select sender_id from reported_messages where report_id = r.id) end;
  if who is null or not exists (select 1 from profiles where id = who) then raise exception 'Kişi bulunamadı'; end if;
  en := is_en(who);
  if p_action = 'mute' then
    insert into message_mutes (user_id, until) values (who, now() + interval '7 days')
    on conflict (user_id) do update set until = excluded.until, created_at = now();
    perform notify(who, null, 'moderation',
      case when en then 'You can''t send messages for 7 days' else '7 gün mesaj gönderemeyeceksin' end,
      case when en then 'Your messages were found to violate the community guidelines. If you think this is a mistake, write to us.'
           else 'Mesajların topluluk kurallarına aykırı bulundu. Hata olduğunu düşünüyorsan bize yaz.' end, null);
  else
    perform notify(who, null, 'moderation',
      case when en then 'Warning: community guidelines' else 'Uyarı: topluluk kuralları' end,
      case when en then 'You were found to have violated the community guidelines. If it happens again, your account may be restricted.'
           else 'Topluluk kurallarına aykırı davrandığın tespit edildi. Tekrarlanırsa hesabın kısıtlanabilir.' end, null);
  end if;
  insert into moderation_log (report_id, target_type, target_id, target_user, action, reason, snapshot, by_admin)
  values (r.id, r.target_type, r.target_id, who, case p_action when 'mute' then 'muted' else 'warned' end, r.reason, '{}', true);
  -- Grup mesajı yaptırımdan sonra da kaldırılabilsin diye o şikâyet açık kalır.
  if r.target_type <> 'group_message' then
    update reports set resolved_at = now() where target_id = r.target_id and resolved_at is null;
  end if;
end; $$;
revoke execute on function admin_sanction(uuid, text) from public, anon;
grant execute on function admin_sanction(uuid, text) to authenticated;

create or replace function wipe_group_message(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m chat_group_messages;
begin
  select * into m from chat_group_messages where id = p_id for update;
  delete from polls where m.post_type = 'poll' and id = m.post_id and post_id is null;
  update chat_group_messages set body = '🚫', has_spoiler = false, meme_id = null, meme = null, media_id = null,
    media = null, gif = null, post_type = null, post_id = null, deleted_at = now()
  where id = p_id;
  update notifications n set body = case when is_en(n.user_id) then 'Message deleted' else 'Mesaj silindi' end
  where n.actor_id = m.sender_id and n.url = '/group/' || m.group_id and n.kind = 'group' and n.created_at = m.created_at;
end; $$;
revoke all on function wipe_group_message(uuid) from public, anon, authenticated;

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
  -- Grup mesajı: herkesten kalkar, yerinde "silindi" izi kalır. Kişi mesajı şikâyet edene zaten görünmez.
  if r.target_type = 'group_message' then
    select sender_id into owner from chat_group_messages where id = r.target_id and deleted_at is null;
    if owner is not null then
      perform wipe_group_message(r.target_id);
      if is_en(owner) then
        perform notify(owner, null, 'moderation', 'A group message of yours was removed',
          'It was removed for violating the community guidelines.', null);
      else
        perform notify(owner, null, 'moderation', 'Bir grup mesajın kaldırıldı',
          'Topluluk kurallarına aykırı bulunduğu için kaldırıldı.', null);
      end if;
    end if;
    update reports set resolved_at = now(), auto_action = 'removed' where target_id = r.target_id and resolved_at is null;
    return;
  end if;
  tbl := case r.target_type
    when 'review' then 'reviews' when 'reply' then 'review_replies' when 'comment' then 'comments'
    when 'meme' then 'memes' when 'creation' then 'creations' when 'post' then 'posts'
    when 'poll' then 'polls' end;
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

-- Şikâyet kuyruğu: şikâyet edilen mesajın kopyası.
create or replace function public.admin_reports()
 returns table(id uuid, created_at timestamp with time zone, reason text, target_type text, target_id uuid, reporter text, target_user text, target_username text, review_body text, review_media uuid, report_count integer, meme_image text, meme_text text, ai_status text, ai_reason text)
 language sql
 stable
 set search_path to 'public'
as $function$
  select r.id, r.created_at, r.reason, r.target_type, r.target_id,
         coalesce(rp.display_name, rp.username),
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username, mu.display_name, mu.username,
                  cu.display_name, cu.username, ou.display_name, ou.username, gu.display_name, gu.username, pu.display_name, pu.username, su.display_name, su.username),
         coalesce(tu.username, ru.username, mu.username, cu.username, ou.username, gu.username, pu.username, su.username),
         coalesce(rv.body, nullif(co.body, ''), cr.title || ' — ' || left(cr.description, 300), gp.body, pl.body,
                  nullif(concat_ws(E'\n', nullif(rm.snapshot->>'body', ''), rm.snapshot->'media'->>'title', rm.snapshot->>'poll'), '')),
         coalesce(rv.media_id, mm.media_id, gp.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url, co.gif->>'url', cm.image_url, rm.snapshot->'meme'->>'imageUrl', rm.snapshot->'gif'->>'url'),
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text, cm.top_text, cm.bottom_text,
                          rm.snapshot->'meme'->>'topText', rm.snapshot->'meme'->>'bottomText'), ''),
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
  left join memes cm on cm.id = co.meme_id
  left join profiles ou on ou.id = co.user_id
  left join posts gp on r.target_type = 'post' and gp.id = r.target_id
  left join profiles gu on gu.id = gp.user_id
  left join polls pl on r.target_type = 'poll' and pl.id = r.target_id
  left join profiles pu on pu.id = pl.user_id
  left join reported_messages rm on rm.report_id = r.id
  left join profiles su on su.id = rm.sender_id
  where is_admin() and r.resolved_at is null
  order by case r.ai_status when 'unsure' then 0 when 'error' then 1 when 'pending' then 2 else 3 end, r.created_at desc
  limit 200;
$function$;

-- Sohbet listeleri: son mesajı şikâyet ettiysen içeriği görünmez.
drop function my_groups();
CREATE OR REPLACE FUNCTION public.my_groups()
 RETURNS TABLE(id uuid, name text, role text, media_id uuid, media_type media_type, media_title text, poster_url text, list_id uuid, list_title text, member_count integer, member_avatars text[], last_message text, last_message_at timestamp with time zone, last_sender text, last_spoiler boolean, unread bigint, updated_at timestamp with time zone, last_deleted boolean, last_reported boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select g.id, g.name, me.role, m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), li.id, li.title,
         (select count(*)::int from chat_group_members x where x.group_id = g.id),
         coalesce((select array_agg(p.avatar_url) from (
           select pr.avatar_url from chat_group_members x join profiles pr on pr.id = x.user_id
           where x.group_id = g.id and x.user_id <> auth.uid() order by x.joined_at limit 3) p), '{}'),
         case when lm.reported then '🚫' else lm.body end, lm.created_at, lm.sender, lm.has_spoiler,
         (select count(*) from chat_group_messages x
           where x.group_id = g.id and x.sender_id <> auth.uid() and x.created_at > me.last_read_at and x.deleted_at is null),
         g.updated_at, lm.deleted_at is not null, coalesce(lm.reported, false)
  from chat_group_members me
  join chat_groups g on g.id = me.group_id
  left join media_items m on m.id = g.media_id
  left join lists li on li.id = g.list_id
  left join lateral (
    select x.body, x.created_at, coalesce(pr.display_name, pr.username) as sender, x.has_spoiler, x.deleted_at,
           x.id in (select my_reported_messages()) as reported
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
    and (m.id is not null or li.id is not null)
  order by coalesce(lm.created_at, r.created_at) desc
  limit 200;
$function$;
revoke execute on function my_recommendation_threads() from public, anon;
grant execute on function my_recommendation_threads() to authenticated;
