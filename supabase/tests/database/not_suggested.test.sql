-- "Bunu bana önerme" (20261227140000_not_suggested): yalnızca sahibi görür ve değiştirir; hesap sıfırlanınca silinir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000006a001', 'ns-me@test.local'),
  ('00000000-0000-0000-0000-00000006a002', 'ns-other@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000006a001', 'ns_me'),
  ('00000000-0000-0000-0000-00000006a002', 'ns_other')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title) values
  ('10000000-0000-0000-0000-00000006a101', 'movie', 'NS Film 1'),
  ('10000000-0000-0000-0000-00000006a102', 'movie', 'NS Film 2');
insert into not_suggested (user_id, media_id) values
  ('00000000-0000-0000-0000-00000006a002', '10000000-0000-0000-0000-00000006a102');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000006a001","role":"authenticated"}', true);
select lives_ok($$insert into not_suggested (user_id, media_id) values
  ('00000000-0000-0000-0000-00000006a001', '10000000-0000-0000-0000-00000006a101')$$, 'kendi adına ekler');
select lives_ok($$insert into not_suggested (user_id, media_id) values
  ('00000000-0000-0000-0000-00000006a001', '10000000-0000-0000-0000-00000006a101') on conflict do nothing$$,
  'yinelenen hata vermez');
select results_eq($$select media_id from not_suggested$$, $$values ('10000000-0000-0000-0000-00000006a101'::uuid)$$,
  'başkasınınki görünmez');
select throws_ok($$insert into not_suggested (user_id, media_id) values
  ('00000000-0000-0000-0000-00000006a002', '10000000-0000-0000-0000-00000006a101')$$, '42501', null,
  'başkası adına eklenemez');
delete from not_suggested where user_id = '00000000-0000-0000-0000-00000006a002';
select reset_my_account();
select is((select count(*)::int from not_suggested), 0, 'hesap sıfırlanınca silinir');
reset role;
select is((select count(*)::int from not_suggested where user_id = '00000000-0000-0000-0000-00000006a002'), 1,
  'başkasınınki silinemez');
select ok((select relrowsecurity from pg_class where relname = 'not_suggested'), 'RLS açık');

set local role anon;
select throws_ok('select * from not_suggested', '42501', null, 'oturumsuz okunamaz');
reset role;

select * from finish();
rollback;
