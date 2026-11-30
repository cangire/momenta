-- İtirazı kabul edilmiş içerik yapay zekâ tarafından yeniden kaldırılmasın / içerikten ayrılmasın / spoiler
-- işaretlenmesin: otomatik denetim bu içeriği atlar, şikâyet gelirse karar yöneticiye kalır.
create or replace function ai_exempt(p_target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from moderation_appeals a
    join moderation_log l on l.id = a.log_id
    where l.target_id = p_target and a.status = 'accepted'
  );
$$;
revoke execute on function ai_exempt(uuid) from public, anon, authenticated;
grant execute on function ai_exempt(uuid) to service_role;
