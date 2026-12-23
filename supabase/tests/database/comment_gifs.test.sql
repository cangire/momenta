-- Yorumda GIF / anlık (20261223110000_comment_gifs): yalnızca KLIPY adresi, boş yorum yok, göremediği anlık eklenemez;
-- bakan göremiyorsa anlık gelmez; anlık silinince yazısız yorum da silinir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000aa001', 'cg-a@test.local'),
  ('00000000-0000-0000-0000-0000000aa002', 'cg-b@test.local'),
  ('00000000-0000-0000-0000-0000000aa003', 'cg-c@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-0000000aa001', 'cg_a'),
  ('00000000-0000-0000-0000-0000000aa002', 'cg_b'),
  ('00000000-0000-0000-0000-0000000aa003', 'cg_c')
on conflict (id) do update set username = excluded.username;
insert into posts (id, user_id, body) values
  ('20000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000aa001', 'Merhaba');
insert into memes (id, user_id, image_url, aspect, has_spoiler) values
  ('30000000-0000-0000-0000-0000000ac001', '00000000-0000-0000-0000-0000000aa002',
   'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/00000000-0000-0000-0000-0000000aa002/a.jpg', 1, true);

create temp table f (gif jsonb);
insert into f values ('{"kind":"gif","slug":"s","url":"https://static.klipy.com/ii/a.webp","width":320,"height":200,"x":1}');

select throws_ok($$insert into comments (target_type, target_id, user_id, body) values
  ('post', '20000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000aa002', '')$$, '23514', null, 'boş yorum yok');
select throws_ok($$insert into comments (target_type, target_id, user_id, body, gif) values
  ('post', '20000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000aa002', '',
   '{"kind":"gif","url":"https://evil.com/a.gif"}')$$, 'P0001', 'Bu GIF kullanılamaz', 'başka adresten GIF yok');
select lives_ok($$insert into comments (id, target_type, target_id, user_id, body, gif) select
  '40000000-0000-0000-0000-0000000ad001', 'post', '20000000-0000-0000-0000-0000000ab001',
  '00000000-0000-0000-0000-0000000aa002', '', gif from f$$, 'yazısız GIF yorumu');
select is((select gif from comments where id = '40000000-0000-0000-0000-0000000ad001'), (select gif - 'x' from f), 'yalnızca bilinen alanlar');
select ok((select body like '%GIF%' from notifications where user_id = '00000000-0000-0000-0000-0000000aa001'
  and kind = 'comment' order by created_at desc limit 1), 'bildirimde GIF yazar');

-- b gizli hesap: takip etmeyen c onun anlığını ekleyemez, b kendisi ekler.
update profiles set is_private = true where id = '00000000-0000-0000-0000-0000000aa002';
select throws_ok($$insert into comments (target_type, target_id, user_id, body, meme_id) values
  ('post', '20000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000aa003', 'x',
   '30000000-0000-0000-0000-0000000ac001')$$, 'P0001', 'Bu paylaşım kullanılamaz', 'gizli hesabın anlığı eklenemez');
select lives_ok($$insert into comments (id, target_type, target_id, user_id, body, meme_id) values
  ('40000000-0000-0000-0000-0000000ad002', 'post', '20000000-0000-0000-0000-0000000ab001',
   '00000000-0000-0000-0000-0000000aa002', '', '30000000-0000-0000-0000-0000000ac001'),
  ('40000000-0000-0000-0000-0000000ad003', 'post', '20000000-0000-0000-0000-0000000ab001',
   '00000000-0000-0000-0000-0000000aa002', 'yazılı', '30000000-0000-0000-0000-0000000ac001')$$, 'kendi anlığını ekler');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000aa002","role":"authenticated"}', true);
select is((select meme->>'hasSpoiler' from comment_list('post', '20000000-0000-0000-0000-0000000ab001')
  where id = '40000000-0000-0000-0000-0000000ad002'), 'true', 'anlık spoiler işaretiyle gelir');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000aa003","role":"authenticated"}', true);
select ok((select meme is null and meme_id is not null from comment_list('post', '20000000-0000-0000-0000-0000000ab001')
  where id = '40000000-0000-0000-0000-0000000ad003'), 'göremeyen kişiye anlık gelmez');
select is((select gif->>'kind' from comment_list('post', '20000000-0000-0000-0000-0000000ab001')
  where id = '40000000-0000-0000-0000-0000000ad001'), 'gif', 'GIF herkese gelir');
select ok((select bool_and(attachment is not null) and count(*) = 2 from
  comment_previews('[{"k":"p","t":"post","id":"20000000-0000-0000-0000-0000000ab001"}]')), 'önizlemede ekin türü gelir');

reset role;
delete from memes where id = '30000000-0000-0000-0000-0000000ac001';
select is((select count(*)::int from comments where id = '40000000-0000-0000-0000-0000000ad002'), 0, 'yazısız yorum anlıkla silinir');
select is((select body from comments where id = '40000000-0000-0000-0000-0000000ad003'), 'yazılı', 'yazılı yorum kalır');
select is((select meme_id from comments where id = '40000000-0000-0000-0000-0000000ad003'), null, 'bağ boşalır');

select * from finish();
rollback;
