-- Kitaplarda eksik tür ve puan (20261214070000_book_details).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select upsert_media_batch('openlibrary', '[{"external_id":"book:b1","type":"book","title":"K","original_title":null,"year":2001,"poster_url":null,"genres":[],"metadata":{"ol_work_id":"OL1W"}}]'::jsonb);
select upsert_media_batch('openlibrary', '[{"external_id":"book:b2","type":"book","title":"L","original_title":null,"year":2001,"poster_url":null,"genres":["Roman"],"metadata":{"ol_work_id":"OL2W","vote_average":7.0,"vote_count":3}}]'::jsonb);

select is((select count(*)::int from books_needing_ol_info(200) b join external_ids e on e.media_id = b.id
           where e.external_id = 'book:b1'), 1, 'türü ve puanı eksik kitap listede');
select is((select count(*)::int from books_needing_ol_info(200) b join external_ids e on e.media_id = b.id
           where e.external_id = 'book:b2'), 0, 'dolu kitap listede değil');

select set_book_ol_info((select media_id from external_ids where external_id = 'book:b1'), array['Gerilim','Roman'], 8.4, 31);
select is((select genres from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'book:b1'),
          array['Gerilim','Roman'], 'tür yazıldı');
select is((select (metadata->>'vote_average')::numeric from media_items m join external_ids e on e.media_id = m.id
           where e.external_id = 'book:b1'), 8.4, 'puan yazıldı');

select set_book_ol_info((select media_id from external_ids where external_id = 'book:b2'), array['Korku'], 3.0, 99);
select is((select genres || array[metadata->>'vote_average'] from media_items m join external_ids e on e.media_id = m.id
           where e.external_id = 'book:b2'), array['Roman','7.0'], 'var olan tür ve puan ezilmez');

select ok(not has_function_privilege('authenticated', 'set_book_ol_info(uuid, text[], numeric, int)', 'execute'),
          'istemci yazamaz');

select * from finish();
rollback;
