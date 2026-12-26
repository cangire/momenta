-- Grup yöneticiliği (20261226230000_group_admins): kurucu atar ve dağıtır; yönetici yalnızca üyelere dokunur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000ade0a', 'ad-a@test.local'), ('00000000-0000-0000-0000-0000000ade0b', 'ad-b@test.local'), ('00000000-0000-0000-0000-0000000ade0c', 'ad-c@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000ade0a', 'ad_a'), ('00000000-0000-0000-0000-0000000ade0b', 'ad_b'), ('00000000-0000-0000-0000-0000000ade0c', 'ad_c')
on conflict (id) do update set username = excluded.username;
insert into chat_groups (id, name) values ('60000000-0000-0000-0000-0000000ade01', 'AD grup');
insert into chat_group_members (group_id, user_id, role) values
  ('60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0a', 'owner'),
  ('60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0b', 'member'),
  ('60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0c', 'member');
insert into chat_group_messages (id, group_id, sender_id, body) values
  ('70000000-0000-0000-0000-0000000ade01', '60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0a', 'kurucu yazdı'),
  ('70000000-0000-0000-0000-0000000ade02', '60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0c', 'üye yazdı');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000ade0b');
select throws_ok($$select set_group_admin('60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0b', true)$$, 'P0001', 'not_group_owner', 'üye kendini yönetici yapamaz');
select throws_ok($$select remove_group_message('70000000-0000-0000-0000-0000000ade02')$$, 'P0001', 'message_not_found', 'üye başkasının mesajını silemez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ade0a');
select lives_ok($$select set_group_admin('60000000-0000-0000-0000-0000000ade01', '00000000-0000-0000-0000-0000000ade0b', true)$$, 'kurucu yönetici atar');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ade0b');
select throws_ok($$select remove_group_message('70000000-0000-0000-0000-0000000ade01')$$, 'P0001', 'message_not_found', 'yönetici kurucunun mesajını silemez');
select lives_ok($$select remove_group_message('70000000-0000-0000-0000-0000000ade02')$$, 'yönetici üyenin mesajını siler');
select is((select row(body, removed_by_admin)::text from chat_group_messages where id = '70000000-0000-0000-0000-0000000ade02'), '(🚫,t)', 'içerik kalmaz');
delete from chat_group_members where user_id in ('00000000-0000-0000-0000-0000000ade0a', '00000000-0000-0000-0000-0000000ade0c');
select is((select string_agg(role, ',' order by role) from chat_group_members where group_id = '60000000-0000-0000-0000-0000000ade01'), 'admin,owner', 'yönetici üyeyi çıkarır, kurucuyu çıkaramaz');
select throws_ok($$select disband_group('60000000-0000-0000-0000-0000000ade01')$$, 'P0001', 'not_group_owner', 'yönetici grubu dağıtamaz');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ade0a');
select lives_ok($$select disband_group('60000000-0000-0000-0000-0000000ade01')$$, 'kurucu dağıtır');
reset role;
select is((select count(*)::int from chat_group_messages where group_id = '60000000-0000-0000-0000-0000000ade01'), 0, 'mesajlar da gider');
select is((select count(*)::int from notifications where user_id = '00000000-0000-0000-0000-0000000ade0b' and kind = 'group' and url is null), 1, 'kalan üyeye haber gider');

select * from finish();
rollback;
