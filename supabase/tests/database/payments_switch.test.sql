-- Satın alma anahtarı (20261227120000_payments_switch): başlangıçta açık, herkes okur, yalnızca yönetici değiştirir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000007c001', 'pay-me@test.local');

select is((select value from app_config where key = 'payments_open'), 'true'::jsonb, 'başlangıçta açık');
select ok(not has_function_privilege('anon', 'admin_set_payments_open(boolean)', 'execute'), 'oturumsuz çağıramaz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000007c001","role":"authenticated"}', true);
select is((select value from app_config where key = 'payments_open'), 'true'::jsonb, 'üye ayarı okur');
select throws_ok('select admin_set_payments_open(false)', 'forbidden', 'yönetici olmayan değiştiremez');
reset role;
select is((select value from app_config where key = 'payments_open'), 'true'::jsonb, 'ayar değişmedi');

select * from finish();
rollback;
