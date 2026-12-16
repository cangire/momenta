-- Tanıyabileceğin kişiler (20261220070000_suggest_people): ortak içeriğe göre sıra; gizli, engelli, sessize alınmış,
-- takip edilen, istek gönderilen ve kütüphanesi boş hesaplar çıkmaz; oturumsuz çağrılamaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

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

select * from finish();
rollback;
