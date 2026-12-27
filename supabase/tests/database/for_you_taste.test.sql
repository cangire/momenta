-- Sana özel akış (20261224110000_for_you_taste): dinlenen sanatçı ve sevilen tür öne çıkar, nedeni arayüz dilinde yazar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000005d001', 'fy-me@test.local'),
  ('00000000-0000-0000-0000-00000005d002', 'fy-genre@test.local'),
  ('00000000-0000-0000-0000-00000005d003', 'fy-artist@test.local'),
  ('00000000-0000-0000-0000-00000005d004', 'fy-other@test.local');
insert into profiles (id, username, is_private) values
  ('00000000-0000-0000-0000-00000005d001', 'fy_me', false),
  ('00000000-0000-0000-0000-00000005d002', 'fy_genre', false),
  ('00000000-0000-0000-0000-00000005d003', 'fy_artist', false),
  ('00000000-0000-0000-0000-00000005d004', 'fy_other', false)
on conflict (id) do update set username = excluded.username, is_private = excluded.is_private;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-00000005e001', 'movie', 'FY Film 1', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005e002', 'movie', 'FY Film 2', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005e003', 'music', 'FY Şarkı 1', '{Şarkı}', '{"artists":["FY Grup"]}'),
  ('10000000-0000-0000-0000-00000005e004', 'movie', 'FY Film 3', '{Korku}', '{}'),
  ('10000000-0000-0000-0000-00000005e005', 'music', 'FY Şarkı 2', '{Şarkı}', '{"artists":["FY Grup"]}'),
  ('10000000-0000-0000-0000-00000005e006', 'game', 'FY Oyun', '{Korku}', '{}');
-- Listem yalnızca "Sonra": yeni kullanıcının ilk seçimleri de ilgi sayılır.
insert into user_library (user_id, media_id, status) values
  ('00000000-0000-0000-0000-00000005d001', '10000000-0000-0000-0000-00000005e001', 'planned'),
  ('00000000-0000-0000-0000-00000005d001', '10000000-0000-0000-0000-00000005e002', 'planned'),
  ('00000000-0000-0000-0000-00000005d001', '10000000-0000-0000-0000-00000005e003', 'planned');
insert into reviews (user_id, media_id, body) values
  ('00000000-0000-0000-0000-00000005d002', '10000000-0000-0000-0000-00000005e004', 'FY tür'),
  ('00000000-0000-0000-0000-00000005d003', '10000000-0000-0000-0000-00000005e005', 'FY sanatçı'),
  ('00000000-0000-0000-0000-00000005d004', '10000000-0000-0000-0000-00000005e006', 'FY başka');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000005d001","role":"authenticated"}', true);
select is((select reason from for_you_feed(100, 0, true) where body = 'FY tür'), 'Sevdiğin türden: Korku', 'sevilen tür');
select is((select reason from for_you_feed(100, 0, true) where body = 'FY sanatçı'), 'Dinlediğin sanatçı: FY Grup',
          'dinlenen sanatçı');
select is((select reason from for_you_feed(100, 0, true) where body = 'FY başka'), 'Toplulukta yeni',
          'başka içerik türündeki aynı tür adı sayılmaz (korku filmi ≠ korku oyunu)');
select results_eq(
  $$select body from for_you_feed(100, 0, true) where body like 'FY %'$$,
  $$values ('FY sanatçı'::text), ('FY tür'::text), ('FY başka'::text)$$, 'sıra: sanatçı, tür, diğerleri');
select set_config('request.headers', '{"accept-language":"en"}', true);
select is((select reason from for_you_feed(100, 0, true) where body = 'FY tür'), 'A genre you like', 'İngilizce neden');
select is((select reason from for_you_feed(100, 0, true) where body = 'FY sanatçı'), 'You listen to FY Grup',
          'İngilizce sanatçı nedeni');
reset role;

select * from finish();
rollback;
