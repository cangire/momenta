-- Mesaja tepki (20261226150000_message_reactions): yalnızca sohbettekiler verir ve görür, kişi başına tek tepki.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000ab00a', 'mr-a@test.local'), ('00000000-0000-0000-0000-0000000ab00b', 'mr-b@test.local'), ('00000000-0000-0000-0000-0000000ab00c', 'mr-c@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000ab00a', 'mr_a'), ('00000000-0000-0000-0000-0000000ab00b', 'mr_b'), ('00000000-0000-0000-0000-0000000ab00c', 'mr_c')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values ('10000000-0000-0000-0000-0000000ab001', 'movie', 'MR Film', '{Drama}', '{}');
insert into follows (follower_id, following_id) values ('00000000-0000-0000-0000-0000000ab00a', '00000000-0000-0000-0000-0000000ab00b'), ('00000000-0000-0000-0000-0000000ab00b', '00000000-0000-0000-0000-0000000ab00a');
insert into recommendations (id, from_user, to_user, media_id) values
  ('40000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000ab00a', '00000000-0000-0000-0000-0000000ab00b', '10000000-0000-0000-0000-0000000ab001');
insert into recommendation_messages (id, recommendation_id, sender_id, body) values
  ('50000000-0000-0000-0000-0000000ab001', '40000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000ab00a', 'selam');
insert into chat_groups (id, name, created_by) values ('60000000-0000-0000-0000-0000000ab001', 'MR grup', '00000000-0000-0000-0000-0000000ab00a');
insert into chat_group_members (group_id, user_id, role) values
  ('60000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000ab00a', 'owner'), ('60000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000ab00b', 'member');
insert into chat_group_messages (id, group_id, sender_id, body, has_spoiler) values
  ('70000000-0000-0000-0000-0000000ab001', '60000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000ab00a', 'grup selamı', false);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000ab00b');
select lives_ok($$select react_message('50000000-0000-0000-0000-0000000ab001', 'message', '❤️')$$, 'karşı taraf tepki verir');
select lives_ok($$select react_message('50000000-0000-0000-0000-0000000ab001', 'message', '😂')$$, 'tepkisini değiştirir');
select lives_ok($$select react_message('70000000-0000-0000-0000-0000000ab001', 'group', '🔥')$$, 'üye grup mesajına tepki verir');
select lives_ok($$select react_message('40000000-0000-0000-0000-0000000ab001', 'recommendation', '👏')$$, 'öneri kartına tepki verir');
select throws_ok($$select react_message('50000000-0000-0000-0000-0000000ab001', 'message', 'küfür')$$, '23514', null, 'listede olmayan yazı kabul edilmez');
select throws_ok($$select react_message('70000000-0000-0000-0000-0000000ab001', 'group', null, '{"kind":"sticker","url":"https://ornek.com/a.webp"}')$$,
  'P0001', 'invalid_sticker', 'KLIPY dışı adres kabul edilmez');
select lives_ok($$select react_message('70000000-0000-0000-0000-0000000ab001', 'group', null, '{"kind":"sticker","url":"https://static.klipy.com/a/b.webp","slug":"kedi","width":120,"height":100,"x":"fazla"}')$$, 'çıkartma ile değiştirir');
select is((select row(emoji, sticker ? 'x', sticker->>'slug')::text from message_reactions where group_message_id is not null), '(,f,kedi)', 'çıkartmada yalnızca bilinen alanlar');
select throws_ok($$insert into message_reactions (message_id, user_id, emoji) values ('50000000-0000-0000-0000-0000000ab001', '00000000-0000-0000-0000-0000000ab00a', '👍')$$,
  '42501', null, 'tabloya doğrudan yazılamaz');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ab00a');
select is((select string_agg(emoji, ',' order by emoji) from message_reactions where message_id is not null), '😂', 'kişi başına tek tepki, diğer taraf görür');
select is((select count(*)::int from message_reactions where group_message_id is not null), 1, 'diğer üye de görür');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ab00c');
select is((select count(*)::int from message_reactions), 0, 'sohbette olmayan göremez');
select throws_ok($$select react_message('50000000-0000-0000-0000-0000000ab001', 'message', '👍')$$, 'P0001', 'message_not_found', 'sohbette olmayan tepki veremez');
select throws_ok($$select react_message('40000000-0000-0000-0000-0000000ab001', 'recommendation', '👍')$$, 'P0001', 'message_not_found', 'sohbette olmayan öneriye tepki veremez');
select throws_ok($$select react_message('70000000-0000-0000-0000-0000000ab001', 'group', '👍')$$, 'P0001', 'message_not_found', 'üye olmayan tepki veremez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ab00b');
select react_message('70000000-0000-0000-0000-0000000ab001', 'group', null);
select is((select count(*)::int from message_reactions where group_message_id is not null), 0, 'tepkisini kaldırır');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ab00a');
select delete_message('50000000-0000-0000-0000-0000000ab001', false);
select is((select count(*)::int from message_reactions where message_id is not null), 0, 'mesaj silinince tepkiler de gider');
select is((select emoji from message_reactions where recommendation_id is not null), '👏', 'öneri kartındaki tepki durur');
select throws_ok($$select react_message('50000000-0000-0000-0000-0000000ab001', 'message', '👍')$$, 'P0001', 'message_not_found', 'silinen mesaja tepki verilmez');

reset role;
select * from finish();
rollback;
