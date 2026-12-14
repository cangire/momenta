-- books_needing_languages / set_book_languages: dil bilgisi olmayan kitaplar listelenir, yazılan bir daha
-- listelenmez, metadata'nın geri kalanı korunur (20261216000000_book_languages).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select upsert_media_batch('openlibrary', '[
  {"external_id":"book:OL900W","type":"book","title":"Ekonomi publik","original_title":null,"year":2013,"poster_url":null,"genres":[],"metadata":{"ol_work_id":"OL900W","vote_count":5}},
  {"external_id":"book:OL901W","type":"book","title":"Makro Ekonomi","original_title":null,"year":2010,"poster_url":null,"genres":[],"metadata":{"ol_work_id":"OL901W","languages":["tur"],"edition_count":1}}
]'::jsonb);

select ok(exists(select 1 from books_needing_languages(1000) where ol_work_id = 'OL900W'), 'dil bilgisi olmayan listelenir');
select ok(not exists(select 1 from books_needing_languages(1000) where ol_work_id = 'OL901W'), 'dil bilgisi olan listelenmez');

select is(set_book_languages(jsonb_build_array(jsonb_build_object(
  'id', (select id from books_needing_languages(1000) where ol_work_id = 'OL900W'),
  'languages', '["ind"]'::jsonb, 'edition_count', 1))), 1, 'bir kayıt yazıldı');

select is((select metadata->'languages' || jsonb_build_array(metadata->'vote_count', metadata->'edition_count')
           from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'book:OL900W'),
          '["ind", 5, 1]'::jsonb, 'dil ve baskı yazılır, eski alanlar korunur');
select ok(not exists(select 1 from books_needing_languages(1000) where ol_work_id = 'OL900W'), 'yazılan bir daha listelenmez');

select * from finish();
rollback;
