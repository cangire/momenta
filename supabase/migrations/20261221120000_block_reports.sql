-- Engelleme geliştiriciye de bildirilir (Apple 1.2): biri engellenince yönetici şikâyet listesine "Engelledi"
-- nedeniyle bir kullanıcı şikâyeti düşer. Yapay zekâ incelemesi kullanıcı şikâyetinde yalnızca değerlendirir,
-- işlem yapmaz; karar yöneticide. Aynı kişiyi tekrar engellemek (engeli kaldırıp yeniden) yeni şikâyet açmaz.
create or replace function blocks_report() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from reports
    where reporter_id = new.blocker_id and target_type = 'user' and target_id = new.blocked_id
      and reason = 'Engelledi' and resolved_at is null
  ) then
    insert into reports (reporter_id, target_type, target_id, reason)
    values (new.blocker_id, 'user', new.blocked_id, 'Engelledi');
  end if;
  return new;
end $$;
revoke execute on function blocks_report() from public, anon, authenticated;

drop trigger if exists blocks_report on blocks;
create trigger blocks_report after insert on blocks for each row execute function blocks_report();
