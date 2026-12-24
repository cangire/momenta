-- Tanıyabileceğin kişiler (20261220070000_suggest_people): ortak içeriğe göre sıra; gizli, engelli, sessize alınmış,
-- takip edilen, istek gönderilen ve kütüphanesi boş hesaplar çıkmaz; oturumsuz çağrılamaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000005a001', 'sp-me@test.local'),
  ('00000000-0000-0000-0000-00000005a002', 'sp-twin@test.local'),
  ('00000000-0000-0000-0000-00000005a003', 'sp-some@test.local'),
  ('00000000-0000-0000-0000-00000005a004', 'sp-priv@test.local'),
  ('00000000-0000-0000-0000-00000005a005', 'sp-block@test.local'),
  ('00000000-0000-0000-0000-00000005a006', 'sp-fol@test.local'),
  ('00000000-0000-0000-0000-00000005a007', 'sp-empty@test.local'),
  ('00000000-0000-0000-0000-00000005a008', 'sp-mute@test.local');
insert into profiles (id, username, is_private) values
  ('00000000-0000-0000-0000-00000005a001', 'sp_me', false),
  ('00000000-0000-0000-0000-00000005a002', 'sp_twin', false),
  ('00000000-0000-0000-0000-00000005a003', 'sp_some', false),
  ('00000000-0000-0000-0000-00000005a004', 'sp_priv', true),
  ('00000000-0000-0000-0000-00000005a005', 'sp_block', false),
  ('00000000-0000-0000-0000-00000005a006', 'sp_fol', false),
  ('00000000-0000-0000-0000-00000005a007', 'sp_empty', false),
  ('00000000-0000-0000-0000-00000005a008', 'sp_mute', false)
on conflict (id) do update set username = excluded.username, is_private = excluded.is_private;

insert into media_items (id, type, title) values
  ('10000000-0000-0000-0000-00000005b001', 'movie', 'SP Film 1'),
  ('10000000-0000-0000-0000-00000005b002', 'movie', 'SP Film 2'),
  ('10000000-0000-0000-0000-00000005b003', 'movie', 'SP Film 3');
-- Ben: 1, 2. İkiz: 1, 2 (2 ortak). Biraz: 1, 3 (1 ortak). Diğerleri: 1, 2 (ama elenmeli).
insert into user_library (user_id, media_id, status)
select u, m, 'completed'
from unnest(array['00000000-0000-0000-0000-00000005a001', '00000000-0000-0000-0000-00000005a002',
                  '00000000-0000-0000-0000-00000005a004', '00000000-0000-0000-0000-00000005a005',
                  '00000000-0000-0000-0000-00000005a006', '00000000-0000-0000-0000-00000005a008']::uuid[]) u,
     unnest(array['10000000-0000-0000-0000-00000005b001', '10000000-0000-0000-0000-00000005b002']::uuid[]) m;
insert into user_library (user_id, media_id, status) values
  ('00000000-0000-0000-0000-00000005a003', '10000000-0000-0000-0000-00000005b001', 'completed'),
  ('00000000-0000-0000-0000-00000005a003', '10000000-0000-0000-0000-00000005b003', 'completed');
insert into blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-00000005a005', '00000000-0000-0000-0000-00000005a001');
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-00000005a001', '00000000-0000-0000-0000-00000005a006');
insert into mutes (muter_id, muted_id) values
  ('00000000-0000-0000-0000-00000005a001', '00000000-0000-0000-0000-00000005a008');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000005a001","role":"authenticated"}', true);

select is((select username from suggest_people(10) limit 1), 'sp_twin', 'en çok ortak içeriği olan önce');
select is((select common from suggest_people(10) where username = 'sp_twin'), 2, 'ortak içerik sayısı');
select results_eq(
  $$select username from suggest_people(10) where username like 'sp\_%' order by username$$,
  $$values ('sp_some'::text), ('sp_twin'::text)$$,
  'gizli, engelleyen, takip edilen, sessize alınan, kütüphanesi boş ve kendisi çıkmaz');
select is((select count(*)::int from suggest_people(10) where id = '00000000-0000-0000-0000-00000005a001'), 0,
          'kendini önermez');
select is((select count(*)::int from suggest_people(1)), 1, 'sınır uygulanır');
reset role;

insert into follow_requests (requester_id, target_id) values
  ('00000000-0000-0000-0000-00000005a001', '00000000-0000-0000-0000-00000005a003');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000005a001","role":"authenticated"}', true);
select is((select count(*)::int from suggest_people(10) where username = 'sp_some'), 0,
          'takip isteği gönderilen çıkmaz');
reset role;

set local role anon;
select throws_ok('select * from suggest_people(10)', '42501', null, 'oturumsuz çağrılamaz');
reset role;

-- Neden: aynı oyun, aynı sanatçı, aynı tür; hassas olabilecek makale adıyla anılmaz.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000005a011', 'sr-me@test.local'),
  ('00000000-0000-0000-0000-00000005a012', 'sr-game@test.local'),
  ('00000000-0000-0000-0000-00000005a013', 'sr-artist@test.local'),
  ('00000000-0000-0000-0000-00000005a014', 'sr-genre@test.local'),
  ('00000000-0000-0000-0000-00000005a015', 'sr-article@test.local'),
  ('00000000-0000-0000-0000-00000005a016', 'sr-none@test.local');
insert into profiles (id, username, is_private) values
  ('00000000-0000-0000-0000-00000005a011', 'sr_me', false),
  ('00000000-0000-0000-0000-00000005a012', 'sr_game', false),
  ('00000000-0000-0000-0000-00000005a013', 'sr_artist', false),
  ('00000000-0000-0000-0000-00000005a014', 'sr_genre', false),
  ('00000000-0000-0000-0000-00000005a015', 'sr_article', false),
  ('00000000-0000-0000-0000-00000005a016', 'sr_none', false)
on conflict (id) do update set username = excluded.username, is_private = excluded.is_private;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000005c001', 'game', 'SR Oyun', '{Taktik}', '{}'),
  ('10000000-0000-0000-0000-00000005c002', 'music', 'SR Şarkı 1', '{Şarkı}', '{"artists":["SR Grup"]}'),
  ('10000000-0000-0000-0000-00000005c003', 'music', 'SR Şarkı 2', '{Şarkı}', '{"artists":["sr grup"]}'),
  ('10000000-0000-0000-0000-00000005c004', 'movie', 'SR Film 1', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005c005', 'movie', 'SR Film 2', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005c006', 'movie', 'SR Film 3', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005c007', 'movie', 'SR Film 4', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005c008', 'article', 'SR Makale', '{Sağlık}', '{}'),
  ('10000000-0000-0000-0000-00000005c009', 'movie', 'SR Film 5', '{Dram}', '{}');
insert into user_library (user_id, media_id, status)
select ('00000000-0000-0000-0000-00000005a0' || u)::uuid, ('10000000-0000-0000-0000-00000005c00' || m)::uuid, s::library_status
from (values ('11', 1, 'in_progress'), ('11', 2, 'completed'), ('11', 4, 'completed'), ('11', 5, 'completed'),
             ('11', 8, 'completed'), ('12', 1, 'in_progress'), ('13', 3, 'completed'), ('14', 6, 'completed'),
             ('14', 7, 'completed'), ('15', 8, 'completed'), ('16', 9, 'completed')) v(u, m, s);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000005a011","role":"authenticated"}', true);
select is((select reason from suggest_people(20) where username = 'sr_game'),
  '{"kind":"title","type":"game","value":"SR Oyun","now":true}'::jsonb, 'ikisi de aynı oyunu oynuyor');
select is((select reason from suggest_people(20) where username = 'sr_artist'),
  '{"kind":"artist","type":"music","value":"sr grup"}'::jsonb, 'aynı sanatçı (büyük / küçük harf fark etmez)');
select is((select reason from suggest_people(20) where username = 'sr_genre'),
  '{"kind":"genre","type":"movie","value":"Korku"}'::jsonb, 'ortak içerik yokken aynı tür');
select is((select common || coalesce(reason::text, '-') from suggest_people(20) where username = 'sr_article'),
  '1-', 'makale ortak sayılır ama adıyla anılmaz');
select is((select reason from suggest_people(20) where username = 'sr_none'), null, 'benzerlik yoksa neden yok');
select results_eq(
  $$select username from suggest_people(20) where username in ('sr_game', 'sr_artist', 'sr_genre', 'sr_none')$$,
  $$values ('sr_game'::text), ('sr_artist'::text), ('sr_genre'::text), ('sr_none'::text)$$,
  'sıra: ortak içerik, sanatçı, tür, benzerlik yok');
reset role;

select * from finish();
rollback;
