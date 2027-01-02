-- Kişi sohbetinde anket (20261222180000_person_polls): yalnızca önerinin iki tarafı açar, görür ve oy verir; adlar görünür;
-- silinince soru sohbette kalmaz; engelde kapanır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000009e001', 'pp-a@test.local'),
  ('00000000-0000-0000-0000-00000009e002', 'pp-b@test.local'),
  ('00000000-0000-0000-0000-00000009e003', 'pp-c@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000009e001', 'pp_a'),
  ('00000000-0000-0000-0000-00000009e002', 'pp_b'),
  ('00000000-0000-0000-0000-00000009e003', 'pp_c')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000009f001', 'movie', 'PP Film', '{Drama}', '{}'),
  ('10000000-0000-0000-0000-00000009f002', 'book', 'PP Kitap', '{Drama}', '{}');
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-00000009e001', '00000000-0000-0000-0000-00000009e002'),
  ('00000000-0000-0000-0000-00000009e002', '00000000-0000-0000-0000-00000009e001');
insert into recommendations (id, from_user, to_user, media_id) values
  ('40000000-0000-0000-0000-00000009f001', '00000000-0000-0000-0000-00000009e001',
   '00000000-0000-0000-0000-00000009e002', '10000000-0000-0000-0000-00000009f001');

create temp table ids (k text primary key, id uuid);
grant select on ids to authenticated;
insert into ids select 'p', (create_poll('00000000-0000-0000-0000-00000009e001', 'Hangisi?',
  array['10000000-0000-0000-0000-00000009f001', '10000000-0000-0000-0000-00000009f002']::uuid[], 24, null, false,
  '40000000-0000-0000-0000-00000009f001')->>'id')::uuid;

select is((select body from recommendation_messages where poll_id = (select id from ids where k = 'p')), 'Hangisi?',
  'kişi sohbetine soruyla birlikte mesaj düşer');
select is((select post_id from polls where id = (select id from ids where k = 'p')), null, 'akışa gönderi açılmaz');
select throws_ok($$select create_poll('00000000-0000-0000-0000-00000009e003', 'Hangisi?',
  array['10000000-0000-0000-0000-00000009f001', '10000000-0000-0000-0000-00000009f002']::uuid[], 24, null, false,
  '40000000-0000-0000-0000-00000009f001')$$, 'P0001', 'poll_group', 'dışarıdaki başkasının sohbetine anket açamaz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009e002","role":"authenticated"}', true);
select lives_ok($$select vote_poll((select id from ids where k = 'p'), '10000000-0000-0000-0000-00000009f002')$$, 'karşı taraf oy verir');
select is((select c->'options'->1->'voters' from poll_cards(array[(select id from ids where k = 'p')], null) c), '["pp_b"]'::jsonb,
  'kişi sohbetinde kimin oy verdiği görünür');
delete from polls where id = (select id from ids where k = 'p');
select is((select count(*)::int from polls where id = (select id from ids where k = 'p')), 1, 'karşı taraf anketi silemez');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009e003","role":"authenticated"}', true);
select is((select count(*)::int from poll_cards(array[(select id from ids where k = 'p')], null)), 0, 'dışarıdaki anketi görmez');
select throws_ok($$select vote_poll((select id from ids where k = 'p'), '10000000-0000-0000-0000-00000009f001')$$,
  'P0001', 'Bu anket artık görünmüyor', 'dışarıdaki oy veremez');
reset role;

insert into blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-00000009e001', '00000000-0000-0000-0000-00000009e002');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009e002","role":"authenticated"}', true);
select is((select count(*)::int from poll_cards(array[(select id from ids where k = 'p')], null)), 0, 'engelde anket kapanır');
reset role;
delete from blocks where blocker_id = '00000000-0000-0000-0000-00000009e001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009e001","role":"authenticated"}', true);
delete from polls where id = (select id from ids where k = 'p');
select is((select count(*)::int from polls where id = (select id from ids where k = 'p')), 0, 'açan siler');
reset role;
select is((select body from recommendation_messages where poll_id = (select id from ids where k = 'p')), '📊',
  'silinen anketin sorusu sohbette kalmaz');

select * from finish();
rollback;
