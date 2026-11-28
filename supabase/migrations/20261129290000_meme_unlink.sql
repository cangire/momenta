-- İçerikle ilgisiz memeler artık silinmez: içerik bağlantısı kaldırılır (meme sahibinde kalır). Kayıt ve bildirim.
alter table moderation_log drop constraint moderation_log_action_check;
alter table moderation_log add constraint moderation_log_action_check check (action in ('removed', 'spoiler', 'unlinked'));

create or replace function notify_moderation(p_user uuid, p_type text, p_action text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action = 'spoiler' then
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' spoiler olarak işaretlendi',
      'Önemli olay örgüsü ayrıntısı içerdiği için artık önce gizli görünüyor. ' || coalesce(p_reason, ''), null);
  elsif p_action = 'unlinked' then
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' içerikten ayrıldı',
      'Bağladığın içerikle ilgisiz bulundu; memen silinmedi, profilinde duruyor. Başka bir içeriğe bağlayabilir ya da '
        || 'arkadaşına gönderebilirsin. ' || coalesce(p_reason, ''), null);
  else
    perform notify(p_user, null, 'moderation', moderation_target_label(p_type) || ' kaldırıldı',
      'Topluluk kurallarına aykırı bulunduğu için otomatik olarak kaldırıldı. Neden: ' || coalesce(p_reason, '')
        || ' Hata olduğunu düşünüyorsan bize yaz.', null);
  end if;
end; $$;
revoke execute on function notify_moderation(uuid, text, text, text) from public, anon, authenticated;
grant execute on function notify_moderation(uuid, text, text, text) to service_role;
