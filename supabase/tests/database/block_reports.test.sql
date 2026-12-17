-- Engelleme geliştiriciye bildirilir (Apple 1.2): engelleyince yöneticiye kullanıcı şikâyeti düşer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values
  ('40000000-0000-0000-0000-00000000000a', 'ba@test.local'),
  ('40000000-0000-0000-0000-00000000000b', 'bb@test.local');
insert into profiles (id, username) values
  ('40000000-0000-0000-0000-00000000000a', 'block_a'),
  ('40000000-0000-0000-0000-00000000000b', 'block_b')
on conflict (id) do nothing;

-- Şikâyet incelemesi isteği (pg_net) testte gönderilmez: tetikleyiciyi bu işlem boyunca devre dışı bırak.
alter table reports disable trigger reports_ai_review;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"40000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok(
  $$ insert into blocks (blocker_id, blocked_id)
     values ('40000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-00000000000b') $$,
  'kullanıcı engeller');

reset role;
select is(
  (select count(*)::int from reports
   where reporter_id = '40000000-0000-0000-0000-00000000000a' and target_type = 'user'
     and target_id = '40000000-0000-0000-0000-00000000000b' and reason = 'Engelledi'),
  1, 'engelleme yöneticiye şikâyet olarak düşer');

-- Engeli kaldırıp yeniden engellemek ikinci şikâyet açmaz (ilki çözülmediyse).
delete from blocks where blocker_id = '40000000-0000-0000-0000-00000000000a';
insert into blocks (blocker_id, blocked_id)
  values ('40000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-00000000000b');
select is(
  (select count(*)::int from reports where reporter_id = '40000000-0000-0000-0000-00000000000a'),
  1, 'yeniden engelleme yeni şikâyet açmaz');

select * from finish();
rollback;
