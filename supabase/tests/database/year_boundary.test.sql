-- Yıl sınırı (20261231210000_year_default_istanbul): yıl verilmeyince Türkiye'nin yılı kullanılır, bitirme tarihiyle
-- aynı yıla düşer. Gerçek saate bağlı kalmamak için fonksiyonların now()'ı sabit bir saate çevrilir: search_path'te
-- pg_catalog'dan önce gelen test_clock.now() bulunur. Fonksiyon gövdeleri değişmez, hepsi rollback ile geri alınır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select ok(not prosecdef, proname || ' security invoker') from pg_proc
where oid in ('my_year_summary(int)'::regprocedure, 'my_stats(int)'::regprocedure) order by proname;

create schema test_clock;
create function test_clock.now() returns timestamptz language sql stable as $$
  select current_setting('test.now')::timestamptz;
$$;
grant usage on schema test_clock to authenticated;
alter function my_year_summary(int) set search_path = test_clock, pg_catalog, public;
alter function my_stats(int) set search_path = test_clock, pg_catalog, public;
alter function finish_again(uuid) set search_path = test_clock, pg_catalog, public;
alter function set_finished_on() set search_path = test_clock, pg_catalog, public;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000007c001', 'yb-me@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-00000007c001', 'yb_me')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000007d001', 'movie', 'YB Film', '{}', '{}');
select set_config('test.now', '2030-06-01 12:00+00', true);
insert into user_library (user_id, media_id, status, finished_on) values
  ('00000000-0000-0000-0000-00000007c001', '10000000-0000-0000-0000-00000007d001', 'completed', '2029-05-05');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000007c001","role":"authenticated"}', true);

-- Türkiye'de 31 Aralık 23:59: hâlâ eski yıl.
select set_config('test.now', '2030-12-31 20:59+00', true);
select is((my_year_summary()->>'year')::int, 2030, 'Türkiye gece yarısından önce eski yıl');

-- Türkiye'de 1 Ocak 00:30, UTC'de hâlâ 31 Aralık.
select set_config('test.now', '2030-12-31 21:30+00', true);
select is((my_year_summary()->>'year')::int, 2031, 'Türkiye gece yarısından sonra yeni yıl');
select is((my_year_summary()->>'total')::int, 0, 'yeni yılda henüz bitirilen yok');
select lives_ok($$select finish_again('10000000-0000-0000-0000-00000007d001')$$, 'tekrar bitirdim');
select is((select finished_on from user_library where user_id = '00000000-0000-0000-0000-00000007c001'),
  '2031-01-01'::date, 'bitirme tarihi Türkiye günü');
select is((my_year_summary()->>'total')::int, 1, 'özet: bitirme tarihiyle aynı yıl');
select is((my_stats()->'year'->0->>'count')::int, 1, 'istatistik: bitirme tarihiyle aynı yıl');

-- UTC'de de yeni yıl: sonuç değişmez.
select set_config('test.now', '2031-01-01 00:30+00', true);
select is((my_year_summary()->>'total')::int, 1, 'UTC yılı dönünce de aynı');
select is((my_year_summary(2029)->>'total')::int, 1, 'yıl verilince o yıl');
reset role;

select * from finish();
rollback;
