-- Yıl özeti (20261220080000_year_summary): yalnızca o yıl bitirilenler, tekrarlar bir kez, kendi verisi, aylar 12
-- değer, oturumsuz çağrılamaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000007a001', 'ys-me@test.local'),
  ('00000000-0000-0000-0000-00000007a002', 'ys-other@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000007a001', 'ys_me'),
  ('00000000-0000-0000-0000-00000007a002', 'ys_other')
on conflict (id) do update set username = excluded.username;

insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000007b001', 'movie', 'YS Film A', '{Drama}', '{"runtime_minutes": "100"}'),
  ('10000000-0000-0000-0000-00000007b002', 'movie', 'YS Film A', '{Drama}', '{}'),          -- aynı başlık: tek sayılır
  ('10000000-0000-0000-0000-00000007b003', 'game', 'YS Oyun', '{RPG}', '{}'),
  ('10000000-0000-0000-0000-00000007b004', 'movie', 'YS Eski Film', '{Korku}', '{}'),       -- geçen yıl
  ('10000000-0000-0000-0000-00000007b005', 'movie', 'YS Yarım Film', '{Drama}', '{}');     -- bitmedi

insert into user_library (user_id, media_id, status, rating, playtime_minutes, updated_at) values
  ('00000000-0000-0000-0000-00000007a001', '10000000-0000-0000-0000-00000007b001', 'completed', 9, null, '2025-03-10'),
  ('00000000-0000-0000-0000-00000007a001', '10000000-0000-0000-0000-00000007b002', 'completed', null, null, '2025-03-09'),
  ('00000000-0000-0000-0000-00000007a001', '10000000-0000-0000-0000-00000007b003', 'completed', 7, 600, '2025-11-02'),
  ('00000000-0000-0000-0000-00000007a001', '10000000-0000-0000-0000-00000007b004', 'completed', 10, null, '2024-12-31'),
  ('00000000-0000-0000-0000-00000007a001', '10000000-0000-0000-0000-00000007b005', 'in_progress', null, null, '2025-05-01'),
  ('00000000-0000-0000-0000-00000007a002', '10000000-0000-0000-0000-00000007b003', 'completed', 3, 60, '2025-06-01');
insert into reviews (user_id, media_id, body, created_at) values
  ('00000000-0000-0000-0000-00000007a001', '10000000-0000-0000-0000-00000007b001', 'Güzel', '2025-03-11');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000007a001","role":"authenticated"}', true);

select is((my_year_summary(2025)->>'total')::int, 2, 'o yıl bitirilenler, tekrar bir kez, yarım ve geçen yıl hariç');
select is((my_year_summary(2025)->>'minutes')::int, 700, 'tahmini süre: film 100 dk + oyun 600 dk');
select is(my_year_summary(2025)->'top_rated'->0->>'title', 'YS Film A', 'en yüksek puanlı önce');
select is(jsonb_array_length(my_year_summary(2025)->'months'), 12, 'her ay için bir değer');
select is((my_year_summary(2025)->'months'->>2)::int, 1, 'mart: 1');
select is(my_year_summary(2025)->'first'->>'title', 'YS Film A', 'yılın ilki');
select is(my_year_summary(2025)->'last'->>'title', 'YS Oyun', 'yılın sonuncusu');
select is((my_year_summary(2025)->>'reviews')::int, 1, 'o yıl yazılan yorum');
select is((my_year_summary(2024)->>'total')::int, 1, 'başka yıl ayrı sayılır');
reset role;

-- Aktarma: tarihli kayıt kendi yılında, tarihsiz hiçbir yılda (20261226250000_import_finish_dates).
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000007b006', 'book', 'YS Tarihli', '{}', '{}'),
  ('10000000-0000-0000-0000-00000007b007', 'book', 'YS Tarihsiz', '{}', '{}');
set local role authenticated;
select is(import_library('[{"media_id":"10000000-0000-0000-0000-00000007b006","status":"completed","finished_on":"2023-05-31"},
  {"media_id":"10000000-0000-0000-0000-00000007b007","status":"completed","finished_on":"0000-00-00"}]'), 2, 'ikisi de eklenir');
select is((my_year_summary(2023)->>'total')::int, 1, 'tarihli aktarma kendi yılında');
select is((my_year_summary()->>'total')::int, 0, 'tarihsiz aktarma bu yıl sayılmaz');
select is((my_stats()->>'total')::int, 6, 'toplamlarda ikisi de var');
reset role;

-- Bitirme tarihi ve tekrar (20261226260000_finished_on).
set local role authenticated;
update user_library set rating = 5, updated_at = now() where media_id = '10000000-0000-0000-0000-00000007b004';
select is((my_year_summary(2024)->>'total')::int, 1, 'sonradan puan verince yılı değişmez');
select is((my_year_summary()->>'total')::int, 0, 'bu yıla kaymaz');
select lives_ok($$select finish_again('10000000-0000-0000-0000-00000007b004')$$, 'tekrar bitirdim');
select is((my_year_summary(2024)->>'total')::int + (my_year_summary()->>'total')::int, 2, 'iki yılda da sayılır');
select undo_finish_again('10000000-0000-0000-0000-00000007b004');
select is((my_year_summary()->>'total')::int, 0, 'geri alınır');
update user_library set finished_on = '2022-02-02' where media_id = '10000000-0000-0000-0000-00000007b007';
select is((my_year_summary(2022)->>'total')::int, 1, 'elle verilen tarih');
select throws_ok($$select finish_again('10000000-0000-0000-0000-00000007b005')$$, null, null, 'bitmemiş içerik tekrarlanamaz');
reset role;

set local role anon;
select throws_ok('select my_year_summary(2025)', '42501', null, 'oturumsuz çağrılamaz');
reset role;

select * from finish();
rollback;
