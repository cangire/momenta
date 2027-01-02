-- Anket (20261222120000_polls): sohbette yalnızca üyeler, akışta gönderiyi görebilenler oy verir; oy vermeden sonuç
-- görünmez; akışta kimin oy verdiği hiç dönmez; süresi dolan ankete oy verilemez; itirazla geri yüklenen anket döner.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000009a001', 'pl-a@test.local'),
  ('00000000-0000-0000-0000-00000009a002', 'pl-b@test.local'),
  ('00000000-0000-0000-0000-00000009a003', 'pl-c@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000009a001', 'pl_a'),
  ('00000000-0000-0000-0000-00000009a002', 'pl_b'),
  ('00000000-0000-0000-0000-00000009a003', 'pl_c')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000009b001', 'movie', 'PL Film', '{Drama}', '{}'),
  ('10000000-0000-0000-0000-00000009b002', 'book', 'PL Kitap', '{Drama}', '{}'),
  ('10000000-0000-0000-0000-00000009b003', 'game', 'PL Oyun', '{Drama}', '{}');
-- a ve b sohbette; c dışarıda. c, a'yı takip eder.
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-00000009a003', '00000000-0000-0000-0000-00000009a001');
insert into chat_groups (id, name, created_by) values
  ('30000000-0000-0000-0000-00000009d001', 'PL', '00000000-0000-0000-0000-00000009a001');
insert into chat_group_members (group_id, user_id, role) values
  ('30000000-0000-0000-0000-00000009d001', '00000000-0000-0000-0000-00000009a001', 'owner'),
  ('30000000-0000-0000-0000-00000009d001', '00000000-0000-0000-0000-00000009a002', 'member')
on conflict do nothing;

create temp table ids (k text primary key, id uuid);
grant select on ids to authenticated;

insert into ids select 'grup', (create_poll('00000000-0000-0000-0000-00000009a001', 'Hangisi?',
  array['10000000-0000-0000-0000-00000009b002', '10000000-0000-0000-0000-00000009b001']::uuid[], 24,
  '30000000-0000-0000-0000-00000009d001', false)->>'id')::uuid;
insert into ids select 'akis', (create_poll('00000000-0000-0000-0000-00000009a001', 'Takipçilere',
  array['10000000-0000-0000-0000-00000009b001', '10000000-0000-0000-0000-00000009b002']::uuid[], 72, null, true)->>'id')::uuid;
insert into ids select 'gonderi', post_id from polls where id = (select id from ids where k = 'akis');

select is((select body from chat_group_messages where post_type = 'poll' and post_id = (select id from ids where k = 'grup')),
  'Hangisi?', 'sohbete soruyla birlikte mesaj düşer');
select is((select followers_only from posts where id = (select id from ids where k = 'gonderi')), true,
  'akış anketi bir gönderidir, görünürlüğü korunur');
select throws_ok($$select create_poll('00000000-0000-0000-0000-00000009a003', 'Hangisi?',
  array['10000000-0000-0000-0000-00000009b001', '10000000-0000-0000-0000-00000009b002']::uuid[], 24,
  '30000000-0000-0000-0000-00000009d001', false)$$, 'P0001', 'poll_group', 'üye olmayan sohbette anket açamaz');
select throws_ok($$select create_poll('00000000-0000-0000-0000-00000009a001', 'Hangisi?',
  array['10000000-0000-0000-0000-00000009b001', '10000000-0000-0000-0000-00000009b001']::uuid[], 24, null, false)$$,
  'P0001', 'poll_media', 'aynı içerik iki kez seçenek olamaz');

set local role authenticated;
-- b: sohbet üyesi, a'yı takip etmiyor
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009a002","role":"authenticated"}', true);
select throws_ok($$select create_poll('00000000-0000-0000-0000-00000009a002', 'x?', '{}', 24, null, false)$$, '42501', null,
  'istemci anketi denetimsiz açamaz');
select throws_ok($$select * from poll_votes$$, '42501', null, 'oylar doğrudan okunamaz');
select is((select c->'options'->0->>'title' from poll_cards(array[(select id from ids where k = 'grup')], null) c), 'PL Kitap',
  'seçenekler verilen sırayla');
select is((select c->'options'->0->'votes' from poll_cards(array[(select id from ids where k = 'grup')], null) c), 'null'::jsonb,
  'oy vermeden sonuç görünmez');
select lives_ok($$select vote_poll((select id from ids where k = 'grup'), '10000000-0000-0000-0000-00000009b001')$$, 'üye oy verir');
select lives_ok($$select vote_poll((select id from ids where k = 'grup'), '10000000-0000-0000-0000-00000009b002')$$, 'oyunu değiştirir');
select is((select (c->>'total')::int from poll_cards(array[(select id from ids where k = 'grup')], null) c), 1, 'kişi başına tek oy');
select is((select c->'options'->0->'voters' from poll_cards(array[(select id from ids where k = 'grup')], null) c), '["pl_b"]'::jsonb,
  'sohbette kimin oy verdiği görünür');
select throws_ok($$select vote_poll((select id from ids where k = 'grup'), '10000000-0000-0000-0000-00000009b003')$$,
  'P0001', 'Geçersiz seçenek', 'ankette olmayan içeriğe oy verilemez');
select throws_ok($$select close_poll((select id from ids where k = 'grup'))$$, 'P0001', 'Bu anketi bitiremezsin', 'yalnızca açan bitirir');
select is((select count(*)::int from poll_cards(null, array[(select id from ids where k = 'gonderi')])), 0,
  'takip etmeyen, takipçilere açık anketi görmez');
select throws_ok($$select vote_poll((select id from ids where k = 'akis'), '10000000-0000-0000-0000-00000009b001')$$,
  'P0001', 'Bu anket artık görünmüyor', 'göremediği ankete oy veremez');

-- c: takipçi, sohbette değil
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009a003","role":"authenticated"}', true);
select is((select count(*)::int from poll_cards(array[(select id from ids where k = 'grup')], null)), 0,
  'üye olmayan sohbetteki anketi görmez');
select lives_ok($$select vote_poll((select id from ids where k = 'akis'), '10000000-0000-0000-0000-00000009b001')$$, 'takipçi akışta oy verir');
select is((select c->'options'->0->'voters' from poll_cards(null, array[(select id from ids where k = 'gonderi')]) c), '[]'::jsonb,
  'akışta oy verenlerin adı dönmez');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009a001","role":"authenticated"}', true);
select lives_ok($$select close_poll((select id from ids where k = 'grup'))$$, 'açan bitirir');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009a002","role":"authenticated"}', true);
select throws_ok($$select vote_poll((select id from ids where k = 'grup'), '10000000-0000-0000-0000-00000009b001')$$,
  'P0001', 'Anket bitti', 'biten ankete oy verilemez');
reset role;

insert into moderation_log (target_type, target_id, target_user, action, reason, snapshot)
select 'post', p.id, p.user_id, 'removed', 'deneme', to_jsonb(p) from posts p where p.id = (select id from ids where k = 'gonderi');
select is((select cardinality(q.media_ids) from moderation_log l, jsonb_populate_record(null::polls, l.snapshot->'poll') q
  where l.target_id = (select id from ids where k = 'gonderi')), 2, 'kaldırılan gönderinin anketi kopyada geri yüklenebilir durur');

delete from polls where id = (select id from ids where k = 'grup');
select is((select body from chat_group_messages where post_type = 'poll' and post_id = (select id from ids where k = 'grup')), '',
  'silinen anketin sorusu sohbette kalmaz');

set local role anon;
select throws_ok($$select * from poll_cards(null, null)$$, '42501', null, 'oturumsuz çağrılamaz');
reset role;

select * from finish();
rollback;
