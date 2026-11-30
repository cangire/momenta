-- İngilizce desteği: kullanıcının arayüz dili profilde tutulur; bildirim metinleri alıcının dilinde üretilir.

alter table profiles add column if not exists locale text not null default 'tr' check (locale in ('tr', 'en'));

create or replace function is_en(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select locale = 'en' from profiles where id = p_user), false);
$$;

create or replace function moderation_target_label(p_type text, p_en boolean) returns text
language sql immutable as $$
  select case when not p_en then moderation_target_label(p_type)
    else case p_type
      when 'review' then 'Your review'
      when 'reply' then 'Your reply'
      when 'comment' then 'Your comment'
      when 'meme' then 'Your post'
      when 'creation' then 'Your post'
      else 'Your content' end end;
$$;

create or replace function message_preview(p_body text, p_meme jsonb, p_en boolean) returns text
language sql immutable as $$
  select case when not p_en then message_preview(p_body, p_meme)
    when coalesce(p_body, '') <> '' then p_body
    when p_meme is not null then '🎞️ sent a GIF'
    else '🎬 shared something' end;
$$;

create or replace function public.add_group_members(p_group uuid, p_users uuid[])
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  me uuid := auth.uid();
  u uuid;
  added int := 0;
  g chat_groups;
begin
  if not is_group_member(p_group, me) then raise exception 'Bu grubun üyesi değilsin'; end if;
  select * into g from chat_groups where id = p_group;
  if (select count(*) from chat_group_members where group_id = p_group) + coalesce(array_length(p_users, 1), 0) > 50 then
    raise exception 'Bir grupta en fazla 50 kişi olabilir';
  end if;
  foreach u in array coalesce(p_users, '{}') loop
    if u <> me and is_mutual_follow(me, u) and not is_blocked_between(me, u) then
      insert into chat_group_members (group_id, user_id) values (p_group, u) on conflict do nothing;
      if found then
        added := added + 1;
        perform notify(u, me, 'group',
          display_name_of(me) || case when is_en(u) then ' added you to a group' else ' seni bir gruba ekledi' end,
          g.name, '/group/' || p_group);
      end if;
    end if;
  end loop;
  update chat_groups set updated_at = now() where id = p_group;
  return added;
end;
$function$;

create or replace function public.admin_decide_appeal(p_id uuid, p_accept boolean, p_note text default null::text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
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
                              when 'creation' then 'creations' end;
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

create or replace function public.admin_remove_reported(p_report uuid)
 returns void language plpgsql security definer set search_path to 'public' as $function$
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
    when 'meme' then 'memes' when 'creation' then 'creations' end;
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

create or replace function public.admin_review_promo(p_id uuid, p_approve boolean, p_note text default null::text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare
  s sponsored_placements;
  cr promo_credits;
  en boolean;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into s from sponsored_placements where id = p_id;
  if s.id is null or s.status <> 'pending' then raise exception 'Bekleyen başvuru bulunamadı'; end if;
  en := is_en(s.requested_by);
  update sponsored_placements set review_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
  if not p_approve then
    update sponsored_placements set status = 'rejected', active = false where id = p_id;
    perform notify(s.requested_by, null, 'promo',
      case when en then 'Your promotion request was not approved' else 'Öne çıkarma başvurun onaylanmadı' end,
      coalesce(nullif(trim(coalesce(p_note, '')), ''),
        case when en then 'Your request was not approved because it doesn''t follow the ad guidelines.'
             else 'Başvurun reklam kurallarına uymadığı için onaylanmadı.' end),
      '/creation/' || s.creation_id);
    return;
  end if;
  if s.creation_id is null or s.requested_by is null then
    -- Yönetici reklamı: ödeme yok.
    update sponsored_placements set status = 'approved', active = true where id = p_id;
    return;
  end if;
  select * into cr from promo_credits where user_id = s.requested_by and used_at is null order by created_at limit 1;
  if cr.id is not null then
    update promo_credits set used_at = now() where id = cr.id;
    update sponsored_placements set days = cr.days where id = p_id;
    perform start_promo(p_id, false, cr.payment_ref);
  elsif promo_free_available(s.requested_by) then
    perform start_promo(p_id, true, null);
  else
    update sponsored_placements set status = 'unpaid', active = false where id = p_id;
    if en then
      perform notify(s.requested_by, null, 'promo', 'Your promotion was approved',
        '"' || s.title || '" goes live as soon as you pay. Tap your creation''s page.',
        '/creation/' || s.creation_id);
    else
      perform notify(s.requested_by, null, 'promo', 'Öne çıkarman onaylandı',
        '"' || s.title || '" için ödemeyi yapınca hemen yayına girer. Eserinin sayfasına dokun.',
        '/creation/' || s.creation_id);
    end if;
  end if;
end; $function$;

create or replace function public.admin_update_feedback(p_id uuid, p_status text, p_reply text default null::text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare f feedback;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_status not in ('new', 'seen', 'done') then raise exception 'Geçersiz durum'; end if;
  select * into f from feedback where id = p_id;
  if f.id is null then raise exception 'Bulunamadı'; end if;
  update feedback set status = p_status,
    reply = coalesce(nullif(trim(coalesce(p_reply, '')), ''), reply),
    replied_at = case when nullif(trim(coalesce(p_reply, '')), '') is not null then now() else replied_at end
  where id = p_id;
  if nullif(trim(coalesce(p_reply, '')), '') is not null then
    perform notify(f.user_id, null, 'feedback',
      case when is_en(f.user_id) then 'You got a reply to your feedback' else 'Geri bildirimine cevap geldi' end,
      left(trim(p_reply), 180), '/feedback');
  end if;
end; $function$;

create or replace function public.notify_moderation(p_user uuid, p_type text, p_action text, p_reason text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if is_en(p_user) then
    if p_action = 'spoiler' then
      perform notify(p_user, null, 'moderation', moderation_target_label(p_type, true) || ' was marked as a spoiler',
        'It contains a major plot detail, so it''s now hidden at first. ' || coalesce(p_reason, '')
          || ' If this is a mistake, you can appeal.', '/appeals');
    elsif p_action = 'unlinked' then
      perform notify(p_user, null, 'moderation', moderation_target_label(p_type, true) || ' was unlinked from the title',
        'It was found unrelated to the title you linked; it wasn''t deleted and stays on your profile. '
          || coalesce(p_reason, '') || ' If this is a mistake, you can appeal; appeals are reviewed within a week.',
        '/appeals');
    else
      perform notify(p_user, null, 'moderation', moderation_target_label(p_type, true) || ' was removed',
        'It was automatically removed for violating the community guidelines. Reason: ' || coalesce(p_reason, '')
          || ' If you think this is a mistake, you can appeal; appeals are reviewed within a week.', '/appeals');
    end if;
    return;
  end if;
  if p_action = 'spoiler' then
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' spoiler olarak işaretlendi',
      'Önemli olay örgüsü ayrıntısı içerdiği için artık önce gizli görünüyor. ' || coalesce(p_reason, '')
        || ' Hatalıysa itiraz edebilirsin.', '/appeals');
  elsif p_action = 'unlinked' then
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' içerikten ayrıldı',
      'Bağladığın içerikle ilgisiz bulundu; silinmedi, profilinde duruyor. ' || coalesce(p_reason, '')
        || ' Hatalıysa itiraz edebilirsin; bir hafta içinde incelenir.', '/appeals');
  else
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' kaldırıldı',
      'Topluluk kurallarına aykırı bulunduğu için otomatik olarak kaldırıldı. Neden: ' || coalesce(p_reason, '')
        || ' Hata olduğunu düşünüyorsan itiraz edebilirsin; bir hafta içinde incelenir.', '/appeals');
  end if;
end; $function$;

create or replace function public.on_comment_notify()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare owner uuid; title text; link text; is_clip boolean; en boolean;
begin
  if new.target_type = 'creation' then
    select user_id, creations.title into owner, title from creations where id = new.target_id;
    link := '/creation/' || new.target_id;
    en := is_en(owner);
  else
    select user_id, clip_youtube_id is not null or video_url is not null
      into owner, is_clip from memes where id = new.target_id;
    en := is_en(owner);
    title := case when en then case when is_clip then 'Your clip' else 'Your moment' end
                  else case when is_clip then 'Kesitin' else 'Anlığın' end end;
    link := '/meme/' || new.target_id;
  end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case
      when en then case when new.is_critique then ' wrote a critique' else ' commented' end
      else case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end end,
    coalesce(title, '') || ': ' || new.body, link);
  return new;
end; $function$;

create or replace function public.on_creation_notify_followers()
 returns trigger language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  n int;
  who text := display_name_of(new.user_id);
begin
  if current_setting('momenta.restoring', true) = '1' then return new; end if;
  insert into notifications (user_id, actor_id, kind, title, body, url)
  select f.follower_id, new.user_id, 'creation',
         who || case when is_en(f.follower_id) then ' shared a new creation' else ' yeni bir eser paylaştı' end,
         left(new.title || ' · ' || new.description, 180),
         '/creation/' || new.id
  from follows f
  where f.following_id = new.user_id
    and not is_blocked_between(f.follower_id, new.user_id)
  limit 5000;
  get diagnostics n = row_count;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return new;
end; $function$;

create or replace function public.on_follow_notify()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if is_en(new.following_id) then
    perform notify(new.following_id, new.follower_id, 'follow', 'New follower',
      display_name_of(new.follower_id) || ' started following you',
      '/user/' || (select username from profiles where id = new.follower_id));
  else
    perform notify(new.following_id, new.follower_id, 'follow', 'Yeni takipçi',
      display_name_of(new.follower_id) || ' seni takip etmeye başladı',
      '/user/' || (select username from profiles where id = new.follower_id));
  end if;
  return new;
end; $function$;

create or replace function public.on_group_event_created()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare g chat_groups; m record; en boolean;
begin
  select * into g from chat_groups where id = new.group_id;
  insert into group_event_rsvps (event_id, user_id, response) values (new.id, new.created_by, 'yes')
    on conflict do nothing;
  for m in select user_id from chat_group_members where group_id = new.group_id and user_id <> new.created_by loop
    en := is_en(m.user_id);
    perform notify(m.user_id, new.created_by, 'group',
      display_name_of(new.created_by) || case when en then ' planned a watch party' else ' bir izleme planladı' end,
      new.title || ' — ' || to_char(new.starts_at at time zone 'Europe/Istanbul',
        case when en then 'Mon DD HH24:MI' else 'DD.MM HH24:MI' end) || ' (' || g.name || ')',
      '/group/' || new.group_id);
  end loop;
  return new;
end; $function$;

create or replace function public.on_group_message_notify()
 returns trigger language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  g chat_groups;
  m record;
  link text;
  existing uuid;
  n integer;
  en boolean;
begin
  select * into g from chat_groups where id = new.group_id;
  link := '/group/' || g.id;
  update chat_groups set updated_at = now() where id = g.id;
  for m in select user_id from chat_group_members where group_id = g.id and user_id <> new.sender_id loop
    if is_blocked_between(m.user_id, new.sender_id) then continue; end if;
    en := is_en(m.user_id);
    select id, count into existing, n from notifications
    where user_id = m.user_id and kind = 'group' and url = link and read_at is null
    order by created_at desc limit 1;
    if existing is null then
      insert into notifications (user_id, actor_id, kind, title, body, url)
      values (m.user_id, new.sender_id, 'group', g.name,
              display_name_of(new.sender_id) || ': ' ||
                case when new.has_spoiler then '(spoiler)' else left(message_preview(new.body, new.meme, en), 150) end, link);
    else
      update notifications set
        count = n + 1, actor_id = new.sender_id,
        title = g.name || ' · ' || (n + 1) || case when en then ' new messages' else ' yeni mesaj' end,
        body = display_name_of(new.sender_id) || ': ' ||
               case when new.has_spoiler then '(spoiler)' else left(message_preview(new.body, new.meme, en), 150) end,
        created_at = now(), sent_at = null
      where id = existing;
    end if;
  end loop;
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
    body := '{}'::jsonb,
    headers := internal_headers()
  );
  return new;
end; $function$;

create or replace function public.on_like_notify()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare rv reviews;
begin
  select * into rv from reviews where id = new.review_id;
  perform notify(rv.user_id, new.user_id, 'like',
    display_name_of(new.user_id) || case when is_en(rv.user_id) then ' liked your review' else ' yorumunu beğendi' end,
    (select title from media_items where id = rv.media_id), '/media/' || rv.media_id);
  return new;
end; $function$;

create or replace function public.on_list_like_notify()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare l lists;
begin
  select * into l from lists where id = new.list_id;
  perform notify(l.user_id, new.user_id, 'like',
    display_name_of(new.user_id) || case when is_en(l.user_id) then ' liked your list' else ' listeni beğendi' end,
    l.title, '/list/' || l.id);
  return new;
end; $function$;

create or replace function public.on_message_notify()
 returns trigger language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  r recommendations;
  target uuid;
  link text;
  existing uuid;
  n integer;
  en boolean;
begin
  select * into r from recommendations where id = new.recommendation_id;
  target := case when new.sender_id = r.from_user then r.to_user else r.from_user end;
  link := '/recommendation/' || r.id;

  if target is null or target = new.sender_id or is_blocked_between(target, new.sender_id) then
    return new;
  end if;
  en := is_en(target);

  select id, count into existing, n from notifications
  where user_id = target and kind = 'message' and url = link and read_at is null
  order by created_at desc limit 1;

  if existing is null then
    perform notify(target, new.sender_id, 'message', display_name_of(new.sender_id),
      message_preview(new.body, new.meme, en), link);
  else
    update notifications set
      count = n + 1,
      actor_id = new.sender_id,
      title = display_name_of(new.sender_id) || ' · ' || (n + 1) || case when en then ' new messages' else ' yeni mesaj' end,
      body = left(message_preview(new.body, new.meme, en), 180),
      created_at = now(),
      sent_at = null
    where id = existing;
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return new;
end; $function$;

create or replace function public.on_recommendation_notify()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare en boolean := is_en(new.to_user);
begin
  perform notify(new.to_user, new.from_user, 'recommendation',
    display_name_of(new.from_user) ||
      case when en then
        case when new.list_id is not null then ' sent you a list' else ' sent you a recommendation' end
      else
        case when new.list_id is not null then ' sana bir liste gönderdi' else ' sana bir öneri gönderdi' end
      end,
    coalesce((select title from media_items where id = new.media_id), (select title from lists where id = new.list_id), '')
      || coalesce(' — “' || new.note || '”', ''),
    '/recommendation/' || new.id);
  return new;
end; $function$;

create or replace function public.on_reply_notify()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare rv reviews;
begin
  select * into rv from reviews where id = new.review_id;
  perform notify(rv.user_id, new.user_id, 'reply',
    display_name_of(new.user_id) || case when is_en(rv.user_id) then ' replied to your review' else ' yorumuna cevap verdi' end,
    new.body, '/media/' || rv.media_id);
  return new;
end; $function$;

create or replace function public.send_event_reminders()
 returns integer language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare e record; r record; n int := 0; at_time text;
begin
  for e in select * from group_events where not reminded and starts_at between now() and now() + interval '60 minutes' loop
    at_time := to_char(e.starts_at at time zone 'Europe/Istanbul', 'HH24:MI');
    for r in select user_id from group_event_rsvps where event_id = e.id and response in ('yes', 'maybe') loop
      if is_en(r.user_id) then
        insert into notifications (user_id, actor_id, kind, title, body, url)
        values (r.user_id, null, 'group', 'Starting soon: ' || e.title, 'Starts at ' || at_time, '/group/' || e.group_id);
      else
        insert into notifications (user_id, actor_id, kind, title, body, url)
        values (r.user_id, null, 'group', 'Birazdan: ' || e.title, at_time || '''de başlıyor', '/group/' || e.group_id);
      end if;
      n := n + 1;
    end loop;
    update group_events set reminded = true where id = e.id;
  end loop;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return n;
end; $function$;

create or replace function public.share_list(p_list uuid, p_users uuid[], p_message text default null::text)
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  l lists;
  u uuid;
  n int := 0;
  me text;
begin
  select * into l from lists where id = p_list;
  if l.id is null or l.user_id <> auth.uid() then raise exception 'Yalnızca kendi listeni paylaşabilirsin'; end if;
  if cardinality(p_users) > 20 then raise exception 'En fazla 20 kişi seç'; end if;
  me := display_name_of(auth.uid());
  foreach u in array p_users loop
    continue when u = auth.uid() or is_blocked_between(auth.uid(), u);
    insert into list_shares (list_id, user_id) values (p_list, u) on conflict do nothing;
    perform notify(u, auth.uid(), 'list',
      me || case when is_en(u) then ' shared a list with you' else ' seninle bir liste paylaştı' end,
      coalesce(nullif(trim(coalesce(p_message, '')), '') || ' · ', '') || '“' || l.title || '”', '/list/' || p_list);
    n := n + 1;
  end loop;
  return n;
end; $function$;

create or replace function public.start_promo(p_id uuid, p_free boolean, p_ref text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare s sponsored_placements;
begin
  update sponsored_placements
  set status = 'approved', active = true, starts_at = now(),
      ends_at = now() + make_interval(days => coalesce(days, 7)),
      paid_at = now(), free_credit = p_free, payment_ref = p_ref
  where id = p_id
  returning * into s;
  if is_en(s.requested_by) then
    perform notify(s.requested_by, null, 'promo', 'Your promotion has started',
      '"' || s.title || '" will be shown to people who may be interested for ' || coalesce(s.days, 7) || ' days.',
      '/creation/' || s.creation_id);
  else
    perform notify(s.requested_by, null, 'promo', 'Öne çıkarman başladı',
      '"' || s.title || '" ' || coalesce(s.days, 7) || ' gün boyunca ilgilenebilecek kişilere gösterilecek.',
      '/creation/' || s.creation_id);
  end if;
end; $function$;

-- Kullanıcıya dönen itiraz hata mesajları kullanıcının dilinde.
create or replace function appeal_moderation(p_log uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare l moderation_log; en boolean := is_en(auth.uid());
begin
  select * into l from moderation_log where id = p_log;
  if l.id is null or l.target_user <> auth.uid() then
    raise exception '%', case when en then 'You can''t appeal this action' else 'Bu işlem için itiraz edemezsin' end;
  end if;
  if l.by_admin then
    raise exception '%', case when en then 'Admin decisions can''t be appealed here; send feedback instead'
      else 'Yönetici kararlarına buradan itiraz edilemez; geri bildirim gönder' end;
  end if;
  if l.created_at < now() - interval '30 days' then
    raise exception '%', case when en then 'The appeal period (30 days) has passed' else 'İtiraz süresi (30 gün) doldu' end;
  end if;
  if exists (select 1 from moderation_appeals where log_id = p_log) then
    raise exception '%', case when en then 'You already appealed this action' else 'Bu işleme zaten itiraz ettin' end;
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception '%', case when en then 'Briefly explain why it''s wrong' else 'Neden hatalı olduğunu kısaca yaz' end;
  end if;
  insert into moderation_appeals (log_id, user_id, reason) values (p_log, auth.uid(), left(trim(p_reason), 500));
end; $$;

revoke execute on function is_en(uuid) from public, anon;
