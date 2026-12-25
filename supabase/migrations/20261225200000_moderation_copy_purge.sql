-- Gizlilik metni: kaldırılan içeriğin kopyası en fazla 30 gün tutulur. Kaydın kendisi (karar, neden, itiraz) kalır,
-- içeriğin kopyası silinir. Kopyadaki dosyalar da sahipsiz kalıp storage-cleanup ile gider (03:30, bundan sonra).
-- Bekleyen itiraz varsa kopya karar verilene kadar durur; yoksa itiraz kabul edilse de içerik geri yüklenemezdi.
create or replace function moderation_purge_copies() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update moderation_log l set snapshot = '{}'
  where l.created_at < now() - interval '30 days' and l.snapshot <> '{}'
    and not exists (select 1 from moderation_appeals a where a.log_id = l.id and a.status = 'pending');
  get diagnostics n = row_count;
  return n;
end; $$;
revoke all on function moderation_purge_copies() from public, anon, authenticated;

select cron.schedule('moderation-copy-purge', '20 3 * * *', $$ select moderation_purge_copies(); $$);
