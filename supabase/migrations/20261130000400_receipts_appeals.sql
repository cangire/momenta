-- 1) Görüldü bilgisini kapatma: kişi okusa da karşı tarafa "Görüldü" gitmez (okunmamış sayısı için read_at yine
--    tutulur; karşı tarafın gördüğü seen_at ayrı). İstemci, ayarı kapalı olan kişiye de başkalarınınkini göstermez.
alter table profiles add column hide_read_receipts boolean not null default false;
alter table recommendation_messages add column seen_at timestamptz;
update recommendation_messages set seen_at = read_at where read_at is not null and seen_at is null;

create or replace function message_seen_at() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.read_at is not null and old.read_at is null and new.seen_at is null then
    if not coalesce((select p.hide_read_receipts from profiles p where p.id = auth.uid()), false) then
      new.seen_at := new.read_at;
    end if;
  end if;
  return new;
end; $$;
create trigger recommendation_messages_seen before update of read_at on recommendation_messages
  for each row execute function message_seen_at();

create or replace function set_hide_read_receipts(p_hide boolean) returns void
language sql security definer set search_path = public as $$
  update profiles set hide_read_receipts = p_hide where id = auth.uid();
$$;
revoke execute on function set_hide_read_receipts(boolean) from public, anon;
grant execute on function set_hide_read_receipts(boolean) to authenticated;

-- 2) İtirazlar: yapay zekânın (yönetici değil) kaldırdığı, içerikten ayırdığı ya da spoiler işaretlediği paylaşımlar
--    için 30 gün içinde bir kez itiraz; yönetici bir hafta içinde inceler. Kabulde içerik geri gelir.
create table moderation_appeals (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null unique references moderation_log on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  reason text not null check (char_length(reason) between 5 and 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  admin_note text check (char_length(admin_note) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index on moderation_appeals (status, created_at);
alter table moderation_appeals enable row level security;
create policy "kendi itirazların" on moderation_appeals for select using (user_id = auth.uid() or is_admin());
revoke insert, update, delete on moderation_appeals from authenticated, anon;

/** Kişinin son 30 gündeki otomatik moderasyon işlemleri ve itiraz durumu. */
create or replace function my_moderation_actions()
returns table (log_id uuid, target_type text, action text, reason text, created_at timestamptz, preview text,
               appeal_status text, appeal_note text, can_appeal boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.target_type, l.action, l.reason, l.created_at,
         left(coalesce(l.snapshot->>'title', l.snapshot->>'body', l.snapshot->>'top_text', l.snapshot->>'description', ''), 120),
         a.status, a.admin_note,
         a.id is null and l.created_at > now() - interval '30 days'
  from moderation_log l
  left join moderation_appeals a on a.log_id = l.id
  where l.target_user = auth.uid() and not l.by_admin and l.created_at > now() - interval '90 days'
  order by l.created_at desc
  limit 50;
$$;
revoke execute on function my_moderation_actions() from public, anon;
grant execute on function my_moderation_actions() to authenticated;

create or replace function appeal_moderation(p_log uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare l moderation_log;
begin
  select * into l from moderation_log where id = p_log;
  if l.id is null or l.target_user <> auth.uid() then raise exception 'Bu işlem için itiraz edemezsin'; end if;
  if l.by_admin then raise exception 'Yönetici kararlarına buradan itiraz edilemez; geri bildirim gönder'; end if;
  if l.created_at < now() - interval '30 days' then raise exception 'İtiraz süresi (30 gün) doldu'; end if;
  if exists (select 1 from moderation_appeals where log_id = p_log) then raise exception 'Bu işleme zaten itiraz ettin'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Neden hatalı olduğunu kısaca yaz'; end if;
  insert into moderation_appeals (log_id, user_id, reason) values (p_log, auth.uid(), left(trim(p_reason), 500));
end; $$;
revoke execute on function appeal_moderation(uuid, text) from public, anon;
grant execute on function appeal_moderation(uuid, text) to authenticated;

/** Yönetici: bekleyen itirazlar (en eski önce), içeriğin kopyasıyla. */
create or replace function admin_appeals()
returns table (id uuid, created_at timestamptz, reason text, username text, target_type text, action text,
               ai_reason text, snapshot jsonb, logged_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.created_at, a.reason, p.username, l.target_type, l.action, l.reason, l.snapshot, l.created_at
  from moderation_appeals a
  join moderation_log l on l.id = a.log_id
  join profiles p on p.id = a.user_id
  where is_admin() and a.status = 'pending'
  order by a.created_at;
$$;
revoke execute on function admin_appeals() from public, anon;
grant execute on function admin_appeals() to authenticated;

-- Geri yüklerken yapay zekâ denetimi ve takipçi bildirimi yeniden çalışmasın.
create or replace function on_meme_ai_check() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if current_setting('momenta.restoring', true) = '1' then return new; end if;
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/moderate-meme',
    body := jsonb_build_object('memeId', new.id),
    headers := internal_headers(),
    timeout_milliseconds := 60000
  );
  return new;
end; $$;

create or replace function on_creation_notify_followers() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  n int;
  who text := display_name_of(new.user_id);
begin
  if current_setting('momenta.restoring', true) = '1' then return new; end if;
  insert into notifications (user_id, actor_id, kind, title, body, url)
  select f.follower_id, new.user_id, 'creation',
         who || ' yeni bir eser paylaştı',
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
end; $$;

/** Yönetici: itirazı karara bağla. Kabulde içerik geri gelir (kaldırıldıysa kopyadan, ayrıldıysa bağlantısı,
    spoiler işaretlendiyse işaret kalkar); kişiye sonuç bildirilir. */
create or replace function admin_decide_appeal(p_id uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  a moderation_appeals;
  l moderation_log;
  tbl text;
  note text := nullif(trim(coalesce(p_note, '')), '');
  label text;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into a from moderation_appeals where id = p_id;
  if a.id is null or a.status <> 'pending' then raise exception 'Bekleyen itiraz bulunamadı'; end if;
  select * into l from moderation_log where id = a.log_id;
  label := moderation_target_label(l.target_type);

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
    perform notify(a.user_id, null, 'moderation', 'İtirazın kabul edildi',
      label || ' geri yüklendi. ' || coalesce(note, 'Hatalı karar için kusura bakma.'), '/appeals');
  else
    update moderation_appeals set status = 'rejected', admin_note = note, decided_at = now() where id = p_id;
    perform notify(a.user_id, null, 'moderation', 'İtirazın incelendi',
      'Karar değişmedi. ' || coalesce(note, 'İçerik topluluk kurallarına aykırı bulundu.'), '/appeals');
  end if;
end; $$;
revoke execute on function admin_decide_appeal(uuid, boolean, text) from public, anon;
grant execute on function admin_decide_appeal(uuid, boolean, text) to authenticated;

-- Kaldırma bildirimleri itiraz ekranına götürsün.
create or replace function notify_moderation(p_user uuid, p_type text, p_action text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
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
end; $$;
