-- Erişim kuralları (RLS): listeler, engelleme / sessize alma, incelemeler, cevaplar, öneriler.
-- A: liste ve inceleme sahibi. B: A ile karşılıklı takipleşen arkadaş. C: yabancı. D: A'nın engellediği kişi.
-- P: gizli hesap. Kurulum süper kullanıcıyla (RLS yok), sınamalar `authenticated` rolüyle.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-00000000000a', 'sa@test.local'),
  ('10000000-0000-0000-0000-00000000000b', 'sb@test.local'),
  ('10000000-0000-0000-0000-00000000000c', 'sc@test.local'),
  ('10000000-0000-0000-0000-00000000000d', 'sd@test.local'),
  ('10000000-0000-0000-0000-0000000000ff', 'sp@test.local');
insert into profiles (id, username, is_private) values
  ('10000000-0000-0000-0000-00000000000a', 'rls_a', false),
  ('10000000-0000-0000-0000-00000000000b', 'rls_b', false),
  ('10000000-0000-0000-0000-00000000000c', 'rls_c', false),
  ('10000000-0000-0000-0000-00000000000d', 'rls_d', false),
  ('10000000-0000-0000-0000-0000000000ff', 'rls_p', true)
on conflict (id) do update set is_private = excluded.is_private;

insert into follows (follower_id, following_id) values
  ('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a');
insert into blocks (blocker_id, blocked_id) values
  ('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000d');
insert into mutes (muter_id, muted_id) values
  ('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c');

insert into media_items (id, type, title) values ('10000000-0000-0000-0000-0000000000e1', 'movie', 'RLS Film');
insert into lists (id, user_id, title, is_public) values
  ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Açık liste', true),
  ('10000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Gizli liste', false),
  ('10000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'Paylaşılan gizli', false);
insert into list_items (list_id, media_id) values
  ('10000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000e1');
insert into list_shares (list_id, user_id) values
  ('10000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000b');

insert into reviews (id, user_id, media_id, body) values
  ('10000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-0000000000e1', 'A incelemesi'),
  ('10000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000ff', '10000000-0000-0000-0000-0000000000e1', 'P incelemesi');
insert into recommendations (id, from_user, to_user, media_id) values
  ('10000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-0000000000e1');
insert into recommendation_messages (recommendation_id, sender_id, body) values
  ('10000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-00000000000a', 'izle bunu');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
set local role authenticated;

-- C (yabancı) ---------------------------------------------------------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from lists where user_id = '10000000-0000-0000-0000-00000000000a'), 1,
  'yabancı yalnızca açık listeyi görür');
select is((select count(*)::int from list_items where list_id = '10000000-0000-0000-0000-0000000000a2'), 0,
  'yabancı gizli listenin içeriğini görmez');
select throws_ok(
  $$ insert into list_items (list_id, media_id)
     values ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000e1') $$,
  '42501', null, 'başkasının listesine öğe eklenemez');
select is((select count(*)::int from list_shares where list_id = '10000000-0000-0000-0000-0000000000a3'), 0,
  'yabancı listenin kimlerle paylaşıldığını görmez');
update lists set title = 'ele geçirildi' where id = '10000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from lists where title = 'ele geçirildi'), 0, 'başkasının listesi değiştirilemez');
select is((select count(*)::int from blocks where blocker_id = '10000000-0000-0000-0000-00000000000a'), 0,
  'başkasının engel listesi görünmez');
select is((select count(*)::int from mutes where muter_id = '10000000-0000-0000-0000-00000000000a'), 0,
  'sessize alındığını öğrenemez (sessize alma listesi görünmez)');
select throws_ok(
  $$ insert into blocks (blocker_id, blocked_id)
     values ('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c') $$,
  '42501', null, 'başkası adına engelleme yapılamaz');
select is((select count(*)::int from reviews where id = '10000000-0000-0000-0000-0000000000b1'), 1,
  'açık hesabın incelemesi görünür');
select is((select count(*)::int from reviews where id = '10000000-0000-0000-0000-0000000000b2'), 0,
  'gizli hesabın incelemesi yabancıya görünmez');
delete from reviews where id = '10000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from reviews where id = '10000000-0000-0000-0000-0000000000b1'), 1,
  'başkasının incelemesi silinemez');
select throws_ok(
  $$ insert into recommendations (from_user, to_user, media_id)
     values ('10000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000a',
             '10000000-0000-0000-0000-0000000000e1') $$,
  '42501', null, 'karşılıklı takip yoksa öneri gönderilemez');
select is((select count(*)::int from recommendations where id = '10000000-0000-0000-0000-0000000000c1'), 0,
  'başkalarının önerisi görünmez');
select is((select count(*)::int from recommendation_messages where recommendation_id = '10000000-0000-0000-0000-0000000000c1'), 0,
  'başkalarının öneri sohbeti görünmez');

-- D (A'nın engellediği) -----------------------------------------------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from lists where user_id = '10000000-0000-0000-0000-00000000000a'), 0,
  'engellenen kişi açık listeyi de görmez');
select throws_ok(
  $$ insert into review_replies (review_id, user_id, body)
     values ('10000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000d', 'cevap') $$,
  '42501', null, 'engellenen kişi incelemeye cevap yazamaz');

-- B (arkadaş) ---------------------------------------------------------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from lists where id = '10000000-0000-0000-0000-0000000000a3'), 1,
  'paylaşılan gizli liste paylaşılan kişiye görünür');
select is((select count(*)::int from lists where id = '10000000-0000-0000-0000-0000000000a2'), 0,
  'paylaşılmayan gizli liste arkadaşa da görünmez');
select is((select count(*)::int from recommendation_messages where recommendation_id = '10000000-0000-0000-0000-0000000000c1'), 1,
  'alıcı öneri sohbetini görür');
select lives_ok(
  $$ insert into review_replies (review_id, user_id, body)
     values ('10000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'katılıyorum') $$,
  'arkadaş incelemeye cevap yazabilir');
select throws_ok(
  $$ insert into recommendation_messages (recommendation_id, sender_id, body)
     values ('10000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-00000000000a', 'sahte') $$,
  '42501', null, 'başkası adına mesaj yazılamaz');

-- A (sahip) -----------------------------------------------------------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from lists where user_id = '10000000-0000-0000-0000-00000000000a'), 3,
  'sahip bütün listelerini görür');
select lives_ok(
  $$ insert into list_items (list_id, media_id)
     values ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000e1') $$,
  'sahip kendi listesine öğe ekler');
select is((select count(*)::int from list_shares where list_id = '10000000-0000-0000-0000-0000000000a3'), 1,
  'sahip paylaşımları görür');

select * from finish();
rollback;
