-- Erişim kuralları (RLS): sohbet grupları, üyeler, mesajlar, grup etkinlikleri ve katılım yanıtları.
-- A: grubun sahibi. B: üye. C: grup dışı. Kurulum süper kullanıcıyla, sınamalar `authenticated` rolüyle.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-00000000000a', 'ga@test.local'),
  ('20000000-0000-0000-0000-00000000000b', 'gb@test.local'),
  ('20000000-0000-0000-0000-00000000000c', 'gc@test.local');
insert into profiles (id, username) values
  ('20000000-0000-0000-0000-00000000000a', 'grp_a'),
  ('20000000-0000-0000-0000-00000000000b', 'grp_b'),
  ('20000000-0000-0000-0000-00000000000c', 'grp_c')
on conflict (id) do nothing;

insert into chat_groups (id, name, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', 'Film gecesi', '20000000-0000-0000-0000-00000000000a');
insert into chat_group_members (group_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a', 'owner'),
  ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000b', 'member');
insert into chat_group_messages (group_id, sender_id, body) values
  ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a', 'selam');
insert into group_events (id, group_id, created_by, title, starts_at) values
  ('20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000a1',
   '20000000-0000-0000-0000-00000000000a', 'Cuma filmi', now() + interval '2 days');
insert into group_event_rsvps (event_id, user_id, response) values
  ('20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-00000000000a', 'yes');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
set local role authenticated;

-- C (grup dışı) -------------------------------------------------------------------------------------------------
select pg_temp.as_user('20000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from chat_groups where id = '20000000-0000-0000-0000-0000000000a1'), 0,
  'grup dışı grubu görmez');
select is((select count(*)::int from chat_group_members where group_id = '20000000-0000-0000-0000-0000000000a1'), 0,
  'grup dışı üye listesini görmez');
select is((select count(*)::int from chat_group_messages where group_id = '20000000-0000-0000-0000-0000000000a1'), 0,
  'grup dışı mesajları görmez');
select throws_ok(
  $$ insert into chat_group_messages (group_id, sender_id, body)
     values ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000c', 'sızma') $$,
  '42501', null, 'grup dışı mesaj yazamaz');
select throws_ok(
  $$ insert into chat_group_members (group_id, user_id)
     values ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000c') $$,
  '42501', null, 'kendini gruba ekleyemez');
select is((select count(*)::int from group_events where group_id = '20000000-0000-0000-0000-0000000000a1'), 0,
  'grup dışı etkinlikleri görmez');
select throws_ok(
  $$ insert into group_event_rsvps (event_id, user_id, response)
     values ('20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-00000000000c', 'yes') $$,
  '42501', null, 'grup dışı etkinliğe yanıt veremez');
delete from chat_group_members where user_id = '20000000-0000-0000-0000-00000000000b';

-- B (üye) -------------------------------------------------------------------------------------------------------
select pg_temp.as_user('20000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from chat_group_members where group_id = '20000000-0000-0000-0000-0000000000a1'), 2,
  'grup dışı birini gruptan çıkaramaz; üye listesi tam');
select is((select count(*)::int from chat_group_messages where group_id = '20000000-0000-0000-0000-0000000000a1'), 1,
  'üye mesajları görür');
select lives_ok(
  $$ insert into chat_group_messages (group_id, sender_id, body)
     values ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000b', 'merhaba') $$,
  'üye mesaj yazar');
select throws_ok(
  $$ insert into chat_group_messages (group_id, sender_id, body)
     values ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a', 'sahte') $$,
  '42501', null, 'üye başkası adına mesaj yazamaz');
select throws_ok(
  $$ update chat_group_members set role = 'owner'
     where group_id = '20000000-0000-0000-0000-0000000000a1' and user_id = '20000000-0000-0000-0000-00000000000b' $$,
  '42501', null, 'üye kendini sahip yapamaz (yalnızca okundu zamanı güncellenir)');
select lives_ok(
  $$ update chat_group_members set last_read_at = now()
     where group_id = '20000000-0000-0000-0000-0000000000a1' and user_id = '20000000-0000-0000-0000-00000000000b' $$,
  'üye okundu zamanını günceller');
update chat_groups set name = 'ele geçirildi' where id = '20000000-0000-0000-0000-0000000000a1';
select is((select name from chat_groups where id = '20000000-0000-0000-0000-0000000000a1'), 'Film gecesi',
  'üye grubun adını değiştiremez');
update group_events set title = 'değişti' where id = '20000000-0000-0000-0000-0000000000e1';
select is((select title from group_events where id = '20000000-0000-0000-0000-0000000000e1'), 'Cuma filmi',
  'üye başkasının etkinliğini değiştiremez');
select throws_ok(
  $$ insert into group_events (group_id, created_by, title, starts_at)
     values ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000b', 'Geçmiş', now() - interval '1 day') $$,
  '42501', null, 'geçmiş tarihli etkinlik açılamaz');
select lives_ok(
  $$ insert into group_event_rsvps (event_id, user_id, response)
     values ('20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-00000000000b', 'maybe') $$,
  'üye etkinliğe yanıt verir');

-- A (sahip) -----------------------------------------------------------------------------------------------------
select pg_temp.as_user('20000000-0000-0000-0000-00000000000a');
delete from chat_group_members where user_id = '20000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from chat_group_members where group_id = '20000000-0000-0000-0000-0000000000a1'), 1,
  'sahip üyeyi gruptan çıkarır');

select * from finish();
rollback;
