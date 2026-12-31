-- Önerisiz kişi sohbeti ve paylaşımı kişiye gönderme (20261226180000_person_chats): yalnızca karşılıklı takipte açılır,
-- iki kişi arasında tek düz sohbet, bildirimi "öneri" değildir; göremediğini gönderemez; mesaj silinince bağ da gider.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000bc001', 'pc-a@test.local'),
  ('00000000-0000-0000-0000-0000000bc002', 'pc-b@test.local'),
  ('00000000-0000-0000-0000-0000000bc003', 'pc-c@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-0000000bc001', 'pc_a'),
  ('00000000-0000-0000-0000-0000000bc002', 'pc_b'),
  ('00000000-0000-0000-0000-0000000bc003', 'pc_c')
on conflict (id) do update set username = excluded.username;
-- a ile b karşılıklı; a c'yi takip eder, c etmez.
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-0000000bc002'),
  ('00000000-0000-0000-0000-0000000bc002', '00000000-0000-0000-0000-0000000bc001'),
  ('00000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-0000000bc003');
insert into posts (id, user_id, body, followers_only) values
  ('20000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-0000000bc003', 'Takipçilere', true);

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000bc001","role":"authenticated"}', true);
insert into ids select 'chat', start_chat('00000000-0000-0000-0000-0000000bc002');
select isnt((select id from ids where k = 'chat'), null, 'karşılıklı takipte sohbet açılır');
select throws_ok($$select start_chat('00000000-0000-0000-0000-0000000bc003')$$, 'P0001', 'chat_not_allowed', 'tek yönlü takipte açılmaz');
select throws_ok($$insert into recommendations (from_user, to_user) values
  ('00000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-0000000bc002')$$, '42501', null, 'doğrudan boş öneri eklenemez');
select is((select count(*)::int from my_recommendation_threads()), 1, 'listede düz sohbet de var');
select is(send_post_to_person('00000000-0000-0000-0000-0000000bc002', 'post', '20000000-0000-0000-0000-0000000bc001', null, null),
  (select id from ids where k = 'chat'), 'paylaşım aynı sohbete düşer');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000bc002","role":"authenticated"}', true);
select is(start_chat('00000000-0000-0000-0000-0000000bc001'), (select id from ids where k = 'chat'), 'karşı taraf da aynı sohbeti açar');
select is((select post_type from recommendation_messages), 'post', 'karşı taraf mesajı görür');
select is((select count(*)::int from chat_posts('[{"t":"post","id":"20000000-0000-0000-0000-0000000bc001"}]')), 0, 'göremediği gönderi sohbette de açılmaz');
select throws_ok($$select send_post_to_person('00000000-0000-0000-0000-0000000bc001', 'post', '20000000-0000-0000-0000-0000000bc001', null, null)$$,
  'P0001', 'Bu paylaşım artık görünmüyor', 'göremediğini gönderemez');

reset role;
select is((select count(*)::int from notifications where user_id = '00000000-0000-0000-0000-0000000bc002' and kind = 'recommendation'), 0, 'öneri bildirimi gitmez');
select is((select body from notifications where user_id = '00000000-0000-0000-0000-0000000bc002' and kind = 'message'), '🎬 bir içerik paylaştı', 'mesaj bildirimi gider');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000bc001","role":"authenticated"}', true);
select lives_ok($$select delete_message((select id from recommendation_messages), false)$$, 'gönderen siler');
select is((select post_id from recommendation_messages), null, 'silinince bağ da gider');
select * from finish();
rollback;
