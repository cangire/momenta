-- İçerik kaldırılınca (yapay zekâ ya da yönetici) sahibine nedeniyle birlikte bildirim. Yönetici kaldırmaları da
-- moderation_log'a yazılır (kim kaldırdı: by_admin).

alter table moderation_log add column by_admin boolean not null default false;

create or replace function moderation_target_label(p_type text) returns text
language sql immutable as $$
  select case p_type
    when 'review' then 'Yorumun'
    when 'reply' then 'Cevabın'
    when 'comment' then 'Yorumun'
    when 'meme' then 'Memen'
    when 'creation' then 'Paylaşımın'
    else 'İçeriğin' end;
$$;

-- Yönetici: şikâyet edilen içeriği kaldır, kayda geçir, şikâyetleri kapat, sahibine bildir.
create or replace function admin_remove_reported(p_report uuid)
returns void language plpgsql security definer set search_path = public as $$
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
    perform notify(owner, null, 'moderation', moderation_target_label(r.target_type) || ' kaldırıldı',
      'Topluluk kurallarına aykırı bulunduğu için kaldırıldı. Neden: ' || r.reason, null);
  end if;
  update reports set resolved_at = now(), auto_action = 'removed'
  where target_id = r.target_id and resolved_at is null;
end; $$;
revoke execute on function admin_remove_reported(uuid) from public, anon;
grant execute on function admin_remove_reported(uuid) to authenticated;

-- Otomatik (yapay zekâ) işlemlerde fonksiyon bunu çağırır.
create or replace function notify_moderation(p_user uuid, p_type text, p_action text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action = 'spoiler' then
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' spoiler olarak işaretlendi',
      'Önemli olay örgüsü ayrıntısı içerdiği için artık önce gizli görünüyor. ' || coalesce(p_reason, ''), null);
  else
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' kaldırıldı',
      'Topluluk kurallarına aykırı bulunduğu için otomatik olarak kaldırıldı. Neden: ' || coalesce(p_reason, '')
        || ' Hata olduğunu düşünüyorsan bize yaz.', null);
  end if;
end; $$;
revoke execute on function notify_moderation(uuid, text, text, text) from public, anon, authenticated;
grant execute on function notify_moderation(uuid, text, text, text) to service_role;
