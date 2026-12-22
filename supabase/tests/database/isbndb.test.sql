-- ISBNdb (20261223090000_isbndb): günlük hak, kapağın korunması, abonelik bitince silme.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

select is(isbndb_claim(20, 50), true, 'hak ayrılır');
select is(isbndb_claim(-15, 50), true, 'dönmeyen sonuç iade edilir');
select is(isbndb_claim(46, 50), false, 'sınır aşılacaksa ayrılmaz');
select is((select results from isbndb_usage), 5, 'reddedilen istek sayılmaz');

-- Open Library kitabı + ISBNdb kapağı
select upsert_media_batch('openlibrary', '[{"external_id":"book:OL1W","type":"book","title":"Suç ve Ceza","original_title":"D","year":1866,"poster_url":"https://ol/1.jpg","genres":["Roman"],"metadata":{"ol_work_id":"OL1W"}}]'::jsonb);
select isbndb_attach(jsonb_build_array(jsonb_build_object('id', (select id from media_items where title = 'Suç ve Ceza'),
  'external_id', 'work:suc ve ceza|dosto', 'isbn', '9780000000001', 'cover', 'https://i/1.jpg', 'overview', 'Tanıtım')));
select is((select poster_url from media_items where title = 'Suç ve Ceza'), 'https://i/1.jpg', 'kapak ISBNdb''den');
select upsert_media_batch('openlibrary', '[{"external_id":"book:OL1W","type":"book","title":"Suç ve Ceza","original_title":"D","year":1866,"poster_url":"https://ol/2.jpg","genres":[],"metadata":{"ol_work_id":"OL1W"}}]'::jsonb);
select is((select array[poster_url, metadata->>'ol_poster'] from media_items where title = 'Suç ve Ceza'),
          array['https://i/1.jpg', 'https://ol/2.jpg'], 'Open Library yenilemesi kapağı ezmez, kendi kapağı saklanır');

-- Yalnızca ISBNdb'den bilinen iki kitap; biri Open Library'de bulunuyor
select upsert_media_batch('isbndb', '[
 {"external_id":"work:demir alev|yarro","type":"book","title":"Demir Alev","original_title":"RY","year":2024,"poster_url":"https://i/2.jpg","genres":["Fantastik"],"metadata":{"pages":600,"isbndb_only":true,"isbndb_isbn":"9780000000002","isbndb_cover":"https://i/2.jpg"}},
 {"external_id":"work:oniks firtina|yarro","type":"book","title":"Oniks Fırtına","original_title":"RY","year":2025,"poster_url":"https://i/3.jpg","genres":["Fantastik"],"metadata":{"isbndb_only":true,"isbndb_isbn":"9780000000003","isbndb_cover":"https://i/3.jpg","isbndb_overview":"x"}}
]'::jsonb);
select is((select count(*)::int from isbndb_only_books()), 2, 'çıkışta aranacak kitaplar');
create temp table t as select id, title from media_items where title in ('Demir Alev', 'Oniks Fırtına');
select is(isbndb_adopt((select id from t where title = 'Demir Alev'), 'book:OL2W'), true, 'Open Library kaydı bağlandı');
select upsert_media_batch('openlibrary', '[{"external_id":"book:OL2W","type":"book","title":"Iron Flame","original_title":"RY","year":2023,"poster_url":"https://ol/3.jpg","genres":[],"metadata":{"ol_work_id":"OL2W"}}]'::jsonb);
select is((select count(*)::int from isbndb_only_books()), 1, 'geçen kitap listeden çıkar');
select is((select array[metadata->>'pages', array_to_string(genres, ',')] from media_items where id = (select id from t where title = 'Demir Alev')),
          array[null, ''], 'geçen kitapta işaretsiz ISBNdb bilgisi kalmaz');
select is(isbndb_adopt((select id from t where title = 'Demir Alev'), 'book:OL9W'), false, 'ikinci kez bağlanmaz');

insert into isbndb_cache (query, works) values ('demir alev', '[]');
select is(isbndb_purge(), 3, 'üç kitap temizlendi');
select is((select poster_url from media_items where title = 'Suç ve Ceza'), 'https://ol/2.jpg', 'Open Library kapağına dönüldü');
select is((select array[title, poster_url] from media_items where id = (select id from t where title = 'Demir Alev')),
          array['Iron Flame', 'https://ol/3.jpg'], 'geçen kitap Open Library bilgisiyle kalır');
select is((select array[title, original_title, poster_url] from media_items where id = (select id from t where title = 'Oniks Fırtına')),
          array['ISBN 9780000000003', null, null], 'bulunamayan kitapta yalnızca ISBN kalır, satır silinmez');
select is((select count(*)::int from media_items where metadata::text like '%isbndb%'), 0, 'işaretli veri kalmadı');
select is((select count(*)::int from external_ids where source = 'isbndb') + (select count(*)::int from isbndb_cache), 0,
          'kimlikler ve önbellek silindi');
select ok(not has_function_privilege('authenticated', 'isbndb_purge(text)', 'execute')
          and not has_function_privilege('anon', 'isbndb_attach(jsonb)', 'execute'), 'kullanıcılar çağıramaz');

select * from finish();
rollback;
