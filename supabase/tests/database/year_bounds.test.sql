-- Yıl sınırı Türkiye saati (20261231220000_year_bounds_istanbul): özetteki yorum ve liste sayıları, yılın beğenilen
-- listeleri. Tarihler sabit, çalıştığı güne bağlı değil. Sınır: 2030-12-31 21:00 UTC = 2031-01-01 00:00 Türkiye.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000007e001', 'yl-me@test.local'),
  ('00000000-0000-0000-0000-00000007e002', 'yl-owner@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000007e001', 'yl_me'),
  ('00000000-0000-0000-0000-00000007e002', 'yl_owner')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000007f001', 'movie', 'YL Film 1', '{}', '{}'),
  ('10000000-0000-0000-0000-00000007f002', 'movie', 'YL Film 2', '{}', '{}');
insert into reviews (user_id, media_id, body, created_at) values
  ('00000000-0000-0000-0000-00000007e001', '10000000-0000-0000-0000-00000007f001', 'Önce', '2030-12-31 20:59:59+00'),
  ('00000000-0000-0000-0000-00000007e001', '10000000-0000-0000-0000-00000007f002', 'Sonra', '2030-12-31 21:00+00');
insert into lists (id, user_id, title, is_public, created_at) values
  ('80000000-0000-0000-0000-00000007f001', '00000000-0000-0000-0000-00000007e001', 'Benim önce', true, '2030-12-31 20:59:59+00'),
  ('80000000-0000-0000-0000-00000007f002', '00000000-0000-0000-0000-00000007e001', 'Benim sonra', true, '2030-12-31 21:00+00'),
  ('80000000-0000-0000-0000-00000007f003', '00000000-0000-0000-0000-00000007e002', 'Beğeni önce', true, '2030-01-01'),
  ('80000000-0000-0000-0000-00000007f004', '00000000-0000-0000-0000-00000007e002', 'Beğeni sonra', true, '2030-01-01'),
  ('80000000-0000-0000-0000-00000007f005', '00000000-0000-0000-0000-00000007e002', 'Puan sonra', true, '2030-01-01');
insert into list_likes (list_id, user_id, created_at) values
  ('80000000-0000-0000-0000-00000007f003', '00000000-0000-0000-0000-00000007e001', '2030-12-31 20:59:59+00'),
  ('80000000-0000-0000-0000-00000007f004', '00000000-0000-0000-0000-00000007e001', '2030-12-31 21:00+00');
insert into list_ratings (list_id, user_id, rating, created_at) values
  ('80000000-0000-0000-0000-00000007f005', '00000000-0000-0000-0000-00000007e001', 9, '2030-12-31 21:00+00');

select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'),
  f || ' yalnızca oturumla')
from unnest(array['my_liked_lists(int)', 'my_year_summary(int)']) f;
select ok(not (select prosecdef from pg_proc where oid = 'my_year_summary(int)'::regprocedure), 'özet security invoker');
select ok((select prosecdef from pg_proc where oid = 'my_liked_lists(int)'::regprocedure), 'beğenilen listeler security definer');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000007e001","role":"authenticated"}', true);
select is((my_year_summary(2030)->>'reviews')::int, 1, 'gece yarısından önceki yorum eski yılda');
select is((my_year_summary(2031)->>'reviews')::int, 1, 'gece yarısındaki yorum yeni yılda');
select is((my_year_summary(2030)->>'lists')::int, 1, 'gece yarısından önceki liste eski yılda');
select is((my_year_summary(2031)->>'lists')::int, 1, 'gece yarısındaki liste yeni yılda');
select is((select string_agg(title, ',' order by title) from my_liked_lists(2030)), 'Beğeni önce', 'eski yılın beğenileri');
select is((select string_agg(title, ',' order by title) from my_liked_lists(2031)), 'Beğeni sonra,Puan sonra', 'yeni yılın beğenileri');
select is((select count(*)::int from my_liked_lists(2032)), 0, 'sonraki yıla taşmaz');
reset role;

select * from finish();
rollback;
