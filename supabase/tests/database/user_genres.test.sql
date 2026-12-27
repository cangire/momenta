-- Sevdiğin türler (20261224150000_user_genres): yalnızca sahibi görür; Sana özel ve kişi önerileri kullanır; karşıdakinin
-- seçimi başkasına açığa çıkmaz; hesap sıfırlanınca silinir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000005f001', 'ug-me@test.local'),
  ('00000000-0000-0000-0000-00000005f002', 'ug-lib@test.local'),
  ('00000000-0000-0000-0000-00000005f003', 'ug-pick@test.local');
insert into profiles (id, username, is_private) values
  ('00000000-0000-0000-0000-00000005f001', 'ug_me', false),
  ('00000000-0000-0000-0000-00000005f002', 'ug_lib', false),
  ('00000000-0000-0000-0000-00000005f003', 'ug_pick', false)
on conflict (id) do update set username = excluded.username, is_private = excluded.is_private;
insert into media_items (id, type, title, genres) values
  ('10000000-0000-0000-0000-00000005f101', 'movie', 'UG Film 1', '{Korku}'),
  ('10000000-0000-0000-0000-00000005f102', 'movie', 'UG Film 2', '{Korku}'),
  ('10000000-0000-0000-0000-00000005f103', 'movie', 'UG Film 3', '{Western}');
insert into user_library (user_id, media_id, status) values
  ('00000000-0000-0000-0000-00000005f002', '10000000-0000-0000-0000-00000005f101', 'completed'),
  ('00000000-0000-0000-0000-00000005f002', '10000000-0000-0000-0000-00000005f102', 'completed'),
  ('00000000-0000-0000-0000-00000005f003', '10000000-0000-0000-0000-00000005f103', 'completed');
insert into user_genres (user_id, type, genre) values
  ('00000000-0000-0000-0000-00000005f003', 'movie', 'Korku');
insert into reviews (user_id, media_id, body) values
  ('00000000-0000-0000-0000-00000005f002', '10000000-0000-0000-0000-00000005f101', 'UG yorum');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000005f001","role":"authenticated"}', true);
select lives_ok($$select set_my_genres('[{"type":"game","genre":"Yarış"}]')$$, 'kaydeder');
select lives_ok($$select set_my_genres('[{"type":"movie","genre":"Korku"},{"type":"movie","genre":"Korku"}]')$$,
                'yinelenen tür hata vermez');
select results_eq($$select type::text, genre from user_genres$$, $$values ('movie', 'Korku')$$,
                  'seçimin tamamı değişir; başkasınınki görünmez');
select throws_ok(
  $$insert into user_genres (user_id, type, genre) values ('00000000-0000-0000-0000-00000005f002', 'movie', 'Dram')$$,
  '42501', null, 'başkası adına eklenemez');
select throws_ok($$select set_my_genres('{}')$$, 'P0001', null, 'dizi olmayan reddedilir');
select is((select reason from for_you_feed(100, 0, true) where body = 'UG yorum'), 'Sevdiğin türden: Korku',
          'Sana özel seçilen türü kullanır');
select is((select reason from suggest_people(20) where username = 'ug_lib'),
  '{"kind":"genre","type":"movie","value":"Korku"}'::jsonb, 'o türde kütüphanesi olan kişi önerilir');
select is((select reason from suggest_people(20) where username = 'ug_pick'), null,
          'karşıdakinin tür seçimi neden olarak gösterilmez');
select reset_my_account();
select is((select count(*)::int from user_genres), 0, 'hesap sıfırlanınca silinir');
reset role;

set local role anon;
select throws_ok('select * from user_genres', '42501', null, 'oturumsuz okunamaz');
reset role;

select * from finish();
rollback;
