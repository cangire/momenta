-- Grup fotoğrafı: kurucu ve yöneticiler galeriden bir fotoğraf ya da bir eserin kapağını seçer.
-- * Fotoğraf herkese açık olmayan depoda durur; yalnızca grubun üyeleri okur (istemci kısa süreli bağlantı alır).
-- * Üyeler şikâyet edebilir: kopya alınmaz, yalnızca dosyanın yolu tutulur. Fotoğraf değişince eskisi hemen silinir.
-- * Kaldırılan ya da grubu dağıtılan fotoğrafın dosyası kalırsa gece temizliği siler.

alter table chat_groups
  add column photo_path text,
  add column photo_by uuid references profiles on delete set null,
  add column photo_media_id uuid references media_items on delete set null,
  add constraint chat_groups_one_photo check (photo_path is null or photo_media_id is null),
  add constraint chat_groups_photo_path check (photo_path is null or photo_path like id::text || '/%');
create index on chat_groups (photo_by) where photo_by is not null;
create index on chat_groups (photo_media_id) where photo_media_id is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-photos', 'group-photos', false, 3 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Dosya yolu: <grup>/<yükleyen>-<zaman>.jpg
create function group_photo_access(p_path text, p_edit boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chat_group_members m
    where m.group_id::text = split_part(p_path, '/', 1) and m.user_id = auth.uid()
      and (not p_edit or m.role in ('owner', 'admin')));
$$;
revoke execute on function group_photo_access(text, boolean) from public, anon;
grant execute on function group_photo_access(text, boolean) to authenticated;

-- Momenta yöneticisi yalnızca şikâyet edilen fotoğrafı görür.
create policy "grup fotoğrafını üyeler görür" on storage.objects for select to authenticated
  using (bucket_id = 'group-photos' and (public.group_photo_access(name, false) or (public.is_admin() and exists (
    select 1 from public.reported_messages r where r.snapshot->>'photo_path' = name))));
create policy "grup fotoğrafını yöneticiler yükler" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-photos' and public.group_photo_access(name, true)
    and split_part(name, '/', 2) like auth.uid()::text || '-%');
create policy "grup fotoğrafını yöneticiler siler" on storage.objects for delete to authenticated
  using (bucket_id = 'group-photos' and public.group_photo_access(name, true));

-- Fotoğraf (p_path), eser kapağı (p_media) ya da ikisi de boş: kaldır.
create function set_group_photo(p_group uuid, p_path text default null, p_media uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from chat_group_members where group_id = p_group and user_id = me and role in ('owner', 'admin')) then
    raise exception 'not_group_admin';
  end if;
  if p_path is not null then
    if p_path not like p_group::text || '/' || me::text || '-%' then raise exception 'invalid_photo'; end if;
    if exists (select 1 from message_mutes where user_id = me and until > now()) then
      raise exception 'messaging_restricted';
    end if;
  end if;
  update chat_groups set photo_path = p_path, photo_by = case when p_path is not null then me end,
    photo_media_id = case when p_path is null then p_media end
  where id = p_group;
end; $$;
revoke execute on function set_group_photo(uuid, text, uuid) from public, anon;
grant execute on function set_group_photo(uuid, text, uuid) to authenticated;

-- Şikâyet
alter table reports drop constraint if exists reports_target_type_check;
alter table reports add constraint reports_target_type_check
  check (target_type in ('user', 'review', 'reply', 'meme', 'creation', 'comment', 'post', 'poll', 'message', 'group_message', 'group_photo'));
drop policy "mesaj şikâyeti fonksiyonla" on reports;
create policy "mesaj şikâyeti fonksiyonla" on reports as restrictive for insert
  with check (target_type not in ('message', 'group_message', 'group_photo'));

create function report_group_photo(p_group uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g chat_groups;
  rid uuid;
begin
  select * into g from chat_groups
  where id = p_group and photo_path is not null and photo_by <> me and is_group_member(id, me);
  if g.id is null then raise exception 'photo_not_found'; end if;
  if exists (select 1 from reports r join reported_messages m on m.report_id = r.id
             where r.reporter_id = me and r.target_id = p_group and m.snapshot->>'photo_path' = g.photo_path) then return; end if;
  insert into reports (reporter_id, target_type, target_id, reason) values (me, 'group_photo', p_group, left(p_reason, 500))
  returning id into rid;
  insert into reported_messages (report_id, sender_id, snapshot)
  values (rid, g.photo_by, jsonb_build_object('photo_path', g.photo_path, 'group', g.name));
end; $$;
revoke execute on function report_group_photo(uuid, text) from public, anon;
grant execute on function report_group_photo(uuid, text) to authenticated;

-- Aşağıdakiler var olan fonksiyonlar; yalnızca grup fotoğrafı eklendi.

create or replace function admin_sanction(p_report uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r reports;
  who uuid;
  en boolean;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_action is null or p_action not in ('warn', 'mute', 'freeze7', 'freeze30', 'close') then raise exception 'Geçersiz işlem'; end if;
  select * into r from reports where id = p_report and resolved_at is null;
  if r.id is null then raise exception 'Şikâyet bulunamadı'; end if;
  if r.target_type = 'user' then who := r.target_id;
  elsif r.target_type in ('message', 'group_message', 'group_photo') then
    select sender_id into who from reported_messages where report_id = r.id;
  else
    execute format('select user_id from %I where id = $1', case r.target_type
      when 'review' then 'reviews' when 'reply' then 'review_replies' when 'comment' then 'comments'
      when 'meme' then 'memes' when 'creation' then 'creations' when 'post' then 'posts' when 'poll' then 'polls' end)
      into who using r.target_id;
  end if;
  if who is null or not exists (select 1 from profiles where id = who) then raise exception 'Kişi bulunamadı'; end if;
  if exists (select 1 from admins where user_id = who) then raise exception 'Yöneticiye yaptırım uygulanamaz'; end if;
  en := is_en(who);
  if p_action in ('freeze7', 'freeze30', 'close') then
    perform close_account(who, case p_action when 'freeze7' then 7 when 'freeze30' then 30 end);
  elsif p_action = 'mute' then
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
  values (r.id, r.target_type, r.target_id, who, case p_action when 'mute' then 'muted' when 'warn' then 'warned' when 'close' then 'closed' else 'frozen' end, r.reason, '{}', true);
  -- İçerik yaptırımdan sonra da kaldırılabilsin diye o şikâyet açık kalır.
  if r.target_type in ('user', 'message') then
    update reports set resolved_at = now() where target_id = r.target_id and resolved_at is null;
  end if;
end; $$;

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
  -- Grup fotoğrafı: şikâyet edilen hâlâ duruyorsa gruptan kalkar; dosyayı gece temizliği siler.
  if r.target_type = 'group_photo' then
    update chat_groups g set photo_path = null, photo_by = null from reported_messages rm
    where g.id = r.target_id and rm.report_id = r.id and g.photo_path = rm.snapshot->>'photo_path'
    returning rm.sender_id into owner;
    if owner is not null then
      perform notify(owner, null, 'moderation',
        case when is_en(owner) then 'A group photo you added was removed' else 'Eklediğin grup fotoğrafı kaldırıldı' end,
        case when is_en(owner) then 'It was removed for violating the community guidelines.'
             else 'Topluluk kurallarına aykırı bulunduğu için kaldırıldı.' end, null);
    end if;
    update reports set resolved_at = now(), auto_action = 'removed'
    where target_type = 'group_photo' and target_id = r.target_id and resolved_at is null;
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
                  nullif(concat_ws(E'\n', nullif(rm.snapshot->>'body', ''), rm.snapshot->>'group', rm.snapshot->'media'->>'title', rm.snapshot->>'poll'), '')),
         coalesce(rv.media_id, mm.media_id, gp.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url, co.gif->>'url', cm.image_url, rm.snapshot->'meme'->>'imageUrl', rm.snapshot->'gif'->>'url', rm.snapshot->>'photo_path'),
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

create or replace function orphan_storage_objects(p_limit int default 500)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = public, storage as $$
  with refs as (
    select image_url as url from public.memes
    union all select audio_url from public.memes
    union all select video_url from public.memes
    union all select unnest(video_frames) from public.memes
    union all select cover_url from public.creations
    union all select unnest(gallery_urls) from public.creations
    union all select image_url from public.sponsored_placements
    union all select cover_url from public.lists
    union all select coalesce(snapshot->>'image_url', snapshot->>'cover_url') from public.moderation_log
      where created_at > now() - interval '30 days'
    union all select snapshot->>'audio_url' from public.moderation_log
      where created_at > now() - interval '30 days'
    union all select snapshot->>'video_url' from public.moderation_log
      where created_at > now() - interval '30 days'
  ),
  paths as (
    select distinct substring(url from '/storage/v1/object/public/(.*)$') as p from refs where url is not null
  )
  select o.bucket_id, o.name
  from storage.objects o
  where o.created_at < now() - interval '1 day'
    and ((o.bucket_id in ('memes', 'creations', 'ads', 'list-covers')
          and not exists (select 1 from paths where paths.p = o.bucket_id || '/' || o.name))
      or (o.bucket_id = 'group-photos' and not exists (select 1 from public.chat_groups g where g.photo_path = o.name)))
  order by o.created_at
  limit p_limit;
$$;

drop function my_groups();
CREATE OR REPLACE FUNCTION public.my_groups()
 RETURNS TABLE(id uuid, name text, role text, media_id uuid, media_type media_type, media_title text, poster_url text, list_id uuid, list_title text, member_count integer, member_avatars text[], last_message text, last_message_at timestamp with time zone, last_sender text, last_spoiler boolean, unread bigint, updated_at timestamp with time zone, last_deleted boolean, last_reported boolean, photo_path text, photo_mine boolean, cover_type media_type, cover_title text, cover_poster text)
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
         g.updated_at, lm.deleted_at is not null, coalesce(lm.reported, false),
         g.photo_path, g.photo_by is not distinct from auth.uid(),
         cm.type, loc_title(cm.title, cm.metadata), loc_poster(cm.poster_url, cm.metadata)
  from chat_group_members me
  join chat_groups g on g.id = me.group_id
  left join media_items m on m.id = g.media_id
  left join lists li on li.id = g.list_id
  left join media_items cm on cm.id = g.photo_media_id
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
