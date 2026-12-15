-- Kitap olarak düşmüş manga ciltleri silinir; kütüphanede olan korunur, başka kitaplara ve türlere dokunulmaz
-- (20261220030000_books_remove_manga, _manga_2 ve 20261220050000_books_remove_junk aynı gövde; burada iki kimlikli küçük örnek).
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into media_items (id, type, title, metadata) values
  ('00000000-0000-0000-0000-0000000ab001', 'book', 'Naruto 01', '{"ol_work_id":"OLM1W"}'),
  ('00000000-0000-0000-0000-0000000ab002', 'book', 'Naruto 09', '{"ol_work_id":"OLM2W"}'),
  ('00000000-0000-0000-0000-0000000ab003', 'book', 'Dune', '{"ol_work_id":"OLD1W"}'),
  ('00000000-0000-0000-0000-0000000ab004', 'manga', 'Naruto', '{"ol_work_id":"OLM1W"}');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000ab0ff', 'manga@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000ab0ff', 'manga_user');
insert into user_library (user_id, media_id, status)
  values ('00000000-0000-0000-0000-0000000ab0ff', '00000000-0000-0000-0000-0000000ab002', 'completed');

-- Migration'ın gövdesi (örnek kimliklerle).
with bad(ol_work_id) as (values ('OLM1W'), ('OLM2W'))
delete from media_items m
using bad
where m.type = 'book'
  and m.metadata->>'ol_work_id' = bad.ol_work_id
  and not exists (select 1 from user_library x where x.media_id = m.id)
  and not exists (select 1 from reviews x where x.media_id = m.id)
  and not exists (select 1 from list_items x where x.media_id = m.id)
  and not exists (select 1 from posts x where x.media_id = m.id)
  and not exists (select 1 from creations x where x.media_id = m.id)
  and not exists (select 1 from memes x where x.media_id = m.id)
  and not exists (select 1 from chat_group_messages x where x.media_id = m.id)
  and not exists (select 1 from recommendations x where x.media_id = m.id);

select ok(not exists (select 1 from media_items where id = '00000000-0000-0000-0000-0000000ab001'), 'bağlantısız manga cildi silindi');
select ok(exists (select 1 from media_items where id = '00000000-0000-0000-0000-0000000ab002'), 'kütüphanedeki korundu');
select ok(exists (select 1 from media_items where id = '00000000-0000-0000-0000-0000000ab003'), 'listede olmayan kitaba dokunulmadı');
select ok(exists (select 1 from media_items where id = '00000000-0000-0000-0000-0000000ab004'), 'manga türüne dokunulmadı');

select * from finish();
rollback;
