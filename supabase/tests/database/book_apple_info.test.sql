-- Apple Books adımı: kuyruk (Open Library denenmiş, tür ya da kapak eksik; baskı sayısı çok olan önce) ve yalnızca eksik
-- alanın yazılması (20261220020000_book_apple_info).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select upsert_media_batch('openlibrary', '[
 {"external_id":"ol:A1","type":"book","title":"Az baskı","original_title":null,"year":2000,"poster_url":null,"genres":[],"metadata":{"ol_work_id":"OL1W","edition_count":2,"authors":["A B"]}},
 {"external_id":"ol:A2","type":"book","title":"Çok baskı","original_title":null,"year":2000,"poster_url":"https://x/a.jpg","genres":[],"metadata":{"ol_work_id":"OL2W","edition_count":40,"authors":["C D"]}},
 {"external_id":"ol:A3","type":"book","title":"Denenmemiş","original_title":null,"year":2000,"poster_url":null,"genres":[],"metadata":{"ol_work_id":"OL3W"}},
 {"external_id":"ol:A4","type":"book","title":"Tam","original_title":null,"year":2000,"poster_url":"https://x/b.jpg","genres":["Roman"],"metadata":{"ol_work_id":"OL4W"}}
]'::jsonb);
update media_items set metadata = metadata || jsonb_build_object('ol_checked_at', now()) where type = 'book';
update media_items set metadata = metadata - 'ol_checked_at' where title = 'Denenmemiş';

select is((select array_agg(title) from books_needing_apple_info(10)), array['Çok baskı', 'Az baskı'],
          'yalnızca Open Library denenmiş ve eksik olanlar; baskı sayısı çok olan önce');
select is((select author from books_needing_apple_info(10) where title = 'Çok baskı'), 'C D', 'yazar döner');

select set_book_apple_info((select id from media_items where title = 'Az baskı'), array['Tarih','Savaş'], 'https://a/600x600bb.jpg');
select is((select genres || array[poster_url] from media_items where title = 'Az baskı'),
          array['Tarih','Savaş','https://a/600x600bb.jpg'], 'eksik tür ve kapak yazıldı');

select set_book_apple_info((select id from media_items where title = 'Çok baskı'), array['Roman'], 'https://a/other.jpg');
select is((select poster_url from media_items where title = 'Çok baskı'), 'https://x/a.jpg', 'var olan kapak korunur');

select set_book_apple_info((select id from media_items where title = 'Tam'), array['Felsefe'], null);
select is((select genres from media_items where title = 'Tam'), array['Roman'], 'var olan tür korunur');

select is((select count(*)::int from books_needing_apple_info(10)), 0, 'denenenler 60 gün kuyruğa girmez');

select * from finish();
rollback;
