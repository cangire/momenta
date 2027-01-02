-- Paylaşımı sohbete gönderme (20261222090000_chat_posts): üye olmayan gönderemez, göremediğini gönderemez; kart
-- bakanın yetkisiyle açılır (gizli hesap, yalnızca takipçilere açık gönderi, silinen gönderi).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000008a001', 'cp-a@test.local'),
  ('00000000-0000-0000-0000-00000008a002', 'cp-b@test.local'),
  ('00000000-0000-0000-0000-00000008a003', 'cp-c@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000008a001', 'cp_a'),
  ('00000000-0000-0000-0000-00000008a002', 'cp_b'),
  ('00000000-0000-0000-0000-00000008a003', 'cp_c')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000008b001', 'movie', 'CP Film', '{Drama}', '{}');

-- c yazar; a onu takip eder, b etmez. a ve b aynı sohbette.
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-00000008a001', '00000000-0000-0000-0000-00000008a003');
insert into reviews (id, user_id, media_id, body, has_spoiler) values
  ('20000000-0000-0000-0000-00000008c001', '00000000-0000-0000-0000-00000008a003',
   '10000000-0000-0000-0000-00000008b001', 'Harika', true);
insert into user_library (user_id, media_id, status, rating) values
  ('00000000-0000-0000-0000-00000008a003', '10000000-0000-0000-0000-00000008b001', 'completed', 9);
insert into posts (id, user_id, body, followers_only) values
  ('20000000-0000-0000-0000-00000008c002', '00000000-0000-0000-0000-00000008a003', 'Takipçilere', true);
insert into chat_groups (id, name, created_by) values
  ('30000000-0000-0000-0000-00000008d001', 'CP', '00000000-0000-0000-0000-00000008a001');
insert into chat_group_members (group_id, user_id, role) values
  ('30000000-0000-0000-0000-00000008d001', '00000000-0000-0000-0000-00000008a001', 'owner'),
  ('30000000-0000-0000-0000-00000008d001', '00000000-0000-0000-0000-00000008a002', 'member')
on conflict do nothing;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a001","role":"authenticated"}', true);
select lives_ok($$select send_post_to_chat('30000000-0000-0000-0000-00000008d001', 'review', null,
  '00000000-0000-0000-0000-00000008a003', '10000000-0000-0000-0000-00000008b001')$$, 'üye yorumu gönderir');
select lives_ok($$select send_post_to_chat('30000000-0000-0000-0000-00000008d001', 'post',
  '20000000-0000-0000-0000-00000008c002', null, null)$$, 'takipçi, takipçilere açık gönderiyi gönderir');
select is((select count(*)::int from chat_group_messages where group_id = '30000000-0000-0000-0000-00000008d001'
  and post_id is not null and body = ''), 2, 'mesajda yalnızca bağ var');
select results_eq($$select body, rating::int, has_spoiler from
  chat_posts('[{"t":"review","id":"20000000-0000-0000-0000-00000008c001"}]')$$,
  $$values ('Harika'::text, 9, true)$$, 'yorum kartı: metin, puan, spoiler');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a002","role":"authenticated"}', true);
select is((select count(*)::int from chat_posts('[{"t":"review","id":"20000000-0000-0000-0000-00000008c001"}]')), 1,
  'açık hesabın yorumunu sohbettekiler görür');
select is((select count(*)::int from chat_posts('[{"t":"post","id":"20000000-0000-0000-0000-00000008c002"}]')), 0,
  'takip etmeyen, takipçilere açık gönderiyi sohbette de göremez');
select throws_ok($$select send_post_to_chat('30000000-0000-0000-0000-00000008d001', 'post',
  '20000000-0000-0000-0000-00000008c002', null, null)$$, 'P0001', 'Bu paylaşım artık görünmüyor',
  'göremediği gönderiyi gönderemez');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a003","role":"authenticated"}', true);
select throws_ok($$select send_post_to_chat('30000000-0000-0000-0000-00000008d001', 'post',
  '20000000-0000-0000-0000-00000008c002', null, null)$$, 'P0001', 'Bu sohbete erişimin yok', 'üye olmayan gönderemez');
reset role;

update profiles set is_private = true where id = '00000000-0000-0000-0000-00000008a003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a002","role":"authenticated"}', true);
select is((select count(*)::int from chat_posts('[{"t":"review","id":"20000000-0000-0000-0000-00000008c001"}]')), 0,
  'hesap gizlenince eski mesajdaki kart da kapanır');
reset role;

delete from reviews where id = '20000000-0000-0000-0000-00000008c001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a001","role":"authenticated"}', true);
select is((select count(*)::int from chat_posts('[{"t":"review","id":"20000000-0000-0000-0000-00000008c001"}]')), 0,
  'silinen yorum dönmez');
reset role;

set local role anon;
select throws_ok($$select * from chat_posts('[]')$$, '42501', null, 'oturumsuz çağrılamaz');
reset role;

select * from finish();
rollback;
