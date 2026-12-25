-- Konserler (20261226090000_concerts): yalnızca sahibi görür ve değiştirir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000c0a01', 'ko-a@test.local'), ('00000000-0000-0000-0000-0000000c0a02', 'ko-b@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-0000000c0a01', 'ko_a'), ('00000000-0000-0000-0000-0000000c0a02', 'ko_b')
on conflict (id) do update set username = excluded.username;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c0a01","role":"authenticated"}', true);
select lives_ok($$insert into concerts (artist, day, venue) values ('Duman', '2027-03-12', 'Zorlu PSM')$$, 'kendi konserini ekler');
select throws_ok($$insert into concerts (artist, day) values ('  ', '2027-03-12')$$, '23514', null, 'sanatçı boş olamaz');
select throws_ok($$insert into concerts (user_id, artist, day) values ('00000000-0000-0000-0000-0000000c0a02', 'Duman', '2027-03-12')$$,
  '42501', null, 'başkasının adına ekleyemez');

-- Takipçisi bile göremez, değiştiremez, silemez.
reset role;
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-0000000c0a02', '00000000-0000-0000-0000-0000000c0a01');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c0a02","role":"authenticated"}', true);
select is((select count(*)::int from concerts), 0, 'takipçi göremez');
update concerts set venue = 'x';
delete from concerts;
reset role;
select is((select venue from concerts), 'Zorlu PSM', 'başkası değiştiremez ve silemez');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select * from concerts$$, '42501', null, 'oturumsuz okuyamaz');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c0a01","role":"authenticated"}', true);
select lives_ok($$update concerts set day = '2027-03-13'$$, 'sahibi değiştirir');
reset role;
delete from profiles where id = '00000000-0000-0000-0000-0000000c0a01';
select is((select count(*)::int from concerts), 0, 'hesap silinince silinir');

select * from finish();
rollback;
