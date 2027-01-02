-- Mesaj silme (20261225120000_delete_messages): yalnızca gönderen siler, içerik ve bildirimdeki metin gider; sohbeti
-- silmek yalnızca silenin listesini etkiler, yeni mesajla sohbet geri gelir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000de00a', 'dm-a@test.local'), ('00000000-0000-0000-0000-0000000de00b', 'dm-b@test.local'), ('00000000-0000-0000-0000-0000000de00c', 'dm-c@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000de00a', 'dm_a'), ('00000000-0000-0000-0000-0000000de00b', 'dm_b'), ('00000000-0000-0000-0000-0000000de00c', 'dm_c')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-0000000de001', 'movie', 'DM Film', '{Drama}', '{}');
insert into follows (follower_id, following_id) values ('00000000-0000-0000-0000-0000000de00a', '00000000-0000-0000-0000-0000000de00b'), ('00000000-0000-0000-0000-0000000de00b', '00000000-0000-0000-0000-0000000de00a');
insert into recommendations (id, from_user, to_user, media_id, created_at) values
  ('40000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00a', '00000000-0000-0000-0000-0000000de00b', '10000000-0000-0000-0000-0000000de001', now() - interval '2 hours');
insert into recommendation_messages (id, recommendation_id, sender_id, body, created_at) values
  ('50000000-0000-0000-0000-0000000de001', '40000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00a', 'eski mesaj', now() - interval '1 hour'),
  ('50000000-0000-0000-0000-0000000de002', '40000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00a', 'gizli söz', now());
insert into chat_groups (id, name, created_by) values ('60000000-0000-0000-0000-0000000de001', 'DM grup', '00000000-0000-0000-0000-0000000de00a');
insert into chat_group_members (group_id, user_id, role) values
  ('60000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00a', 'owner'), ('60000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00b', 'member');
update chat_group_members set last_read_at = now() - interval '1 day';
insert into chat_group_messages (id, group_id, sender_id, body, has_spoiler) values
  ('70000000-0000-0000-0000-0000000de001', '60000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00a', 'grup sırrı', false);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
select is((select count(*)::int from notifications where user_id = '00000000-0000-0000-0000-0000000de00b' and body like '%gizli söz%'), 1,
  'mesaj bildirimde de duruyor');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000de00b');
select is((select unread::int from my_recommendation_threads()), 2, 'iki okunmamış mesaj');
select throws_ok($$select delete_message('50000000-0000-0000-0000-0000000de002', false)$$, 'P0001', 'message_not_found',
  'karşı taraf mesajı silemez');
select throws_ok($$select delete_message('70000000-0000-0000-0000-0000000de001', true)$$, 'P0001', 'message_not_found',
  'başka üye grup mesajını silemez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000de00a');
select lives_ok($$select delete_message('50000000-0000-0000-0000-0000000de002', false)$$, 'gönderen siler');
select lives_ok($$select delete_message('70000000-0000-0000-0000-0000000de001', true)$$, 'gönderen grup mesajını siler');
select throws_ok($$select delete_message('50000000-0000-0000-0000-0000000de002', false)$$, 'P0001', 'message_not_found',
  'silinen mesaj yeniden silinemez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000de00b');
select is((select body from recommendation_messages where id = '50000000-0000-0000-0000-0000000de002'), '🚫',
  'içerik karşı taraftan da silinir');
select is((select row(unread::int, last_deleted)::text from my_recommendation_threads()), '(1,t)',
  'silinen okunmamış sayılmaz, son mesaj silindi görünür');
select is((select row(unread::int, last_deleted, last_message)::text from my_groups()), '(0,t,🚫)', 'grupta da');
select is((select count(*)::int from notifications where body like '%gizli söz%' or body like '%grup sırrı%'), 0,
  'bildirimde metin kalmaz');

-- Sohbeti silmek
select lives_ok($$select clear_conversation('00000000-0000-0000-0000-0000000de00a')$$, 'sohbeti kendi listesinden siler');
select is((select row(unread::int, last_message, cleared_at is not null, rec_read_at is not null)::text from my_recommendation_threads()),
  '(0,,t,t)', 'silen kişide eski mesaj ve okunmamış kalmaz');
select is((select count(*)::int from notifications where url = '/recommendation/40000000-0000-0000-0000-0000000de001' and read_at is null),
  0, 'zildeki bildirimleri okundu olur');
select throws_ok($$select clear_conversation('00000000-0000-0000-0000-0000000de00c')$$, 'P0001', 'conversation_not_found', 'sohbeti olmayan kişi temizlenmez');
select pg_temp.as_user('00000000-0000-0000-0000-0000000de00a');
select is((select row(last_message, cleared_at is null)::text from my_recommendation_threads()), '(🚫,t)',
  'karşı tarafta sohbet durur');
select is((select count(*)::int from conversation_clears), 0, 'karşı taraf sildiğini göremez');
reset role;

insert into recommendation_messages (recommendation_id, sender_id, body, created_at) values
  ('40000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000de00a', 'yeni', now() + interval '1 second');
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000de00b');
select is((select row(unread::int, last_message)::text from my_recommendation_threads()), '(1,yeni)',
  'yeni mesajla sohbet geri gelir, eskiler gelmez');
reset role;

select * from finish();
rollback;
