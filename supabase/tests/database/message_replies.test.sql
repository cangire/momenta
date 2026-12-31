-- Mesaja yanıt (20261226220000_message_replies): bağ yalnızca aynı sohbetteki mesaja kurulur; mesajın satırı giderse boşalır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000fe00a', 'mr-a@test.local'), ('00000000-0000-0000-0000-0000000fe00b', 'mr-b@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000fe00a', 'mr_a'), ('00000000-0000-0000-0000-0000000fe00b', 'mr_b')
on conflict (id) do update set username = excluded.username;
insert into chat_groups (id, name) values ('60000000-0000-0000-0000-0000000fe001', 'bir'), ('60000000-0000-0000-0000-0000000fe002', 'iki');
insert into chat_group_members (group_id, user_id, role) values
  ('60000000-0000-0000-0000-0000000fe001', '00000000-0000-0000-0000-0000000fe00a', 'owner'),
  ('60000000-0000-0000-0000-0000000fe001', '00000000-0000-0000-0000-0000000fe00b', 'member'),
  ('60000000-0000-0000-0000-0000000fe002', '00000000-0000-0000-0000-0000000fe00a', 'owner');
insert into chat_group_messages (id, group_id, sender_id, body) values
  ('70000000-0000-0000-0000-0000000fe001', '60000000-0000-0000-0000-0000000fe001', '00000000-0000-0000-0000-0000000fe00a', 'soru'),
  ('70000000-0000-0000-0000-0000000fe002', '60000000-0000-0000-0000-0000000fe002', '00000000-0000-0000-0000-0000000fe00a', 'başka grup');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000fe00b', 'role', 'authenticated')::text, true);
select lives_ok($$insert into chat_group_messages (id, group_id, sender_id, body, reply_to) values
  ('70000000-0000-0000-0000-0000000fe003', '60000000-0000-0000-0000-0000000fe001', '00000000-0000-0000-0000-0000000fe00b', 'cevap', '70000000-0000-0000-0000-0000000fe001')$$, 'gruptaki mesaj yanıtlanır');
select throws_ok($$insert into chat_group_messages (group_id, sender_id, body, reply_to) values
  ('60000000-0000-0000-0000-0000000fe001', '00000000-0000-0000-0000-0000000fe00b', 'x', '70000000-0000-0000-0000-0000000fe002')$$, '23503', null, 'başka grubun mesajı yanıtlanamaz');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000fe00a', 'role', 'authenticated')::text, true);
select lives_ok($$select delete_message('70000000-0000-0000-0000-0000000fe001', true)$$, 'yanıtlanan mesaj silinir');
select is((select row(m.body, q.body)::text from chat_group_messages m join chat_group_messages q on q.id = m.reply_to
  where m.id = '70000000-0000-0000-0000-0000000fe003'), '(cevap,🚫)', 'yanıt durur, alıntının içeriği kalmaz');
reset role;
delete from chat_group_messages where id = '70000000-0000-0000-0000-0000000fe001';
select is((select row(body, reply_to, group_id is not null)::text from chat_group_messages where id = '70000000-0000-0000-0000-0000000fe003'),
  '(cevap,,t)', 'satır giderse yalnızca bağ boşalır');
select col_not_null('public', 'recommendation_messages', 'replies_rec', 'öneriye yanıt işareti hep dolu');

select * from finish();
rollback;
