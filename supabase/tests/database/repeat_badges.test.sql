-- Tekrar rozetleri (20261227200000_repeat_badges): ayrı günler sayılır, baştan başlamak ilk bitirişi korur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000008a001', 'rb-me@test.local'),
  ('00000000-0000-0000-0000-00000008a002', 'rb-other@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000008a001', 'rb_me'),
  ('00000000-0000-0000-0000-00000008a002', 'rb_other')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title) values
  ('10000000-0000-0000-0000-00000008b001', 'tv', 'RB Dizi'),
  ('10000000-0000-0000-0000-00000008b002', 'movie', 'RB Aynı Gün'),
  ('10000000-0000-0000-0000-00000008b003', 'movie', 'RB Tarihsiz');
insert into user_library (user_id, media_id, status, finished_on, past_finishes, progress_season, progress_episode) values
  ('00000000-0000-0000-0000-00000008a001', '10000000-0000-0000-0000-00000008b001', 'completed', '2024-05-01', '{}', 2, 8),
  ('00000000-0000-0000-0000-00000008a001', '10000000-0000-0000-0000-00000008b002', 'completed', '2026-01-02', '{2026-01-02,2026-01-02}', null, null),
  ('00000000-0000-0000-0000-00000008a001', '10000000-0000-0000-0000-00000008b003', 'completed', '2026-01-02', '{null,null}', null, null),
  ('00000000-0000-0000-0000-00000008a002', '10000000-0000-0000-0000-00000008b001', 'completed', '2024-05-01', '{}', 2, 8);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a001","role":"authenticated"}', true);
create temp view mine as
  select title, times from repeats_of('00000000-0000-0000-0000-00000008a001');

select is((select count(*)::int from mine where title = 'RB Aynı Gün'), 0, 'aynı gün art arda basmak tekrar sayılmaz');
select is((select times from mine where title = 'RB Tarihsiz'), 2, 'tarihsizler toplam bir kez');
select is((select count(*)::int from mine where title = 'RB Dizi'), 0, 'bir kez bitirilen listede yok');

select start_again('10000000-0000-0000-0000-00000008b001', 1, 0);
select results_eq($$select status::text, finished_on, past_finishes, progress_season, progress_episode from user_library
  where user_id = auth.uid() and media_id = '10000000-0000-0000-0000-00000008b001'$$,
  $$values ('in_progress', null::date, '{2024-05-01}'::date[], 1::smallint, 0::smallint)$$, 'baştan başlayınca ilk bitiriş geçmişte durur');
select is((select count(*)::int from mine where title = 'RB Dizi'), 0, 'yarıdaki tekrar sayılmaz');

select undo_start_again('10000000-0000-0000-0000-00000008b001', 2, 8);
select results_eq($$select status::text, finished_on, past_finishes, progress_season, progress_episode from user_library
  where user_id = auth.uid() and media_id = '10000000-0000-0000-0000-00000008b001'$$,
  $$values ('completed', '2024-05-01'::date, '{}'::date[], 2::smallint, 8::smallint)$$, 'geri alınca eski tarih ve yer döner');

select start_again('10000000-0000-0000-0000-00000008b001', 1, 0);
update user_library set status = 'completed', progress_season = 2, progress_episode = 8
  where user_id = auth.uid() and media_id = '10000000-0000-0000-0000-00000008b001';
select is((select times from mine where title = 'RB Dizi'), 2, 'yeniden bitince 2. kez');

update user_library set finished_on = null where user_id = auth.uid() and media_id = '10000000-0000-0000-0000-00000008b001';
select start_again('10000000-0000-0000-0000-00000008b001', 1, 0);
select undo_start_again('10000000-0000-0000-0000-00000008b001', 2, 8);
select is((select finished_on from user_library where user_id = auth.uid() and media_id = '10000000-0000-0000-0000-00000008b001'),
  null, 'bilinmeyen tarih geri alınca da bilinmiyor kalır');
select throws_ok($$select start_again('10000000-0000-0000-0000-00000008b009', 1, 0)$$, 'P0001', null, 'bitirilmiş kayıt yoksa hata');
select is((select past_finishes from user_library where user_id = '00000000-0000-0000-0000-00000008a002'), '{}'::date[],
  'başkasının kaydına dokunulmaz');
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select * from repeats_of('00000000-0000-0000-0000-00000008a001')$$, '42501', null, 'oturumsuz okunamaz');
select throws_ok($$select start_again('10000000-0000-0000-0000-00000008b001', 1, 0)$$, '42501', null, 'oturumsuz başlatılamaz');
select throws_ok($$select undo_start_again('10000000-0000-0000-0000-00000008b001', 1, 0)$$, '42501', null, 'oturumsuz geri alınamaz');
reset role;
select * from finish();
rollback;
