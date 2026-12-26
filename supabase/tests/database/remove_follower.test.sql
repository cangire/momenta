-- Takipçiyi çıkarma (20261226200000_remove_follower): yalnızca kendi takipçini çıkarırsın, başka takiplere dokunmaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000bd001', 'rf-a@test.local'),
  ('00000000-0000-0000-0000-0000000bd002', 'rf-b@test.local'),
  ('00000000-0000-0000-0000-0000000bd003', 'rf-c@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-0000000bd001', 'rf_a'),
  ('00000000-0000-0000-0000-0000000bd002', 'rf_b'),
  ('00000000-0000-0000-0000-0000000bd003', 'rf_c')
on conflict (id) do update set username = excluded.username;
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-0000000bd002', '00000000-0000-0000-0000-0000000bd001'),
  ('00000000-0000-0000-0000-0000000bd001', '00000000-0000-0000-0000-0000000bd002'),
  ('00000000-0000-0000-0000-0000000bd002', '00000000-0000-0000-0000-0000000bd003');

select ok(not has_function_privilege('anon', 'remove_follower(uuid)', 'execute'), 'oturumsuz çağrılamaz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000bd001","role":"authenticated"}', true);
select lives_ok($$select remove_follower('00000000-0000-0000-0000-0000000bd002')$$, 'takipçi çıkarılır');
reset role;
select is((select count(*)::int from follows where follower_id = '00000000-0000-0000-0000-0000000bd002'
  and following_id = '00000000-0000-0000-0000-0000000bd001'), 0, 'artık takip etmiyor');
select is((select count(*)::int from follows where '00000000-0000-0000-0000-0000000bd002' in (follower_id, following_id)), 2,
  'benim onu takibim ve onun başkasını takibi durur');
select * from finish();
rollback;
