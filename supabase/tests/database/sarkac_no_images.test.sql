-- Sarkaç yazılarının görselleri silinir, yeniden yazımda boş kalır; diğer yayınlara dokunulmaz
-- (20261220000000_sarkac_no_images).
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select upsert_media_batch('feeds', '[{"external_id":"feed:s1","type":"article","title":"Sarkaç yazısı","original_title":"Sarkaç","year":2026,"poster_url":"https://sarkac.org/wp-content/uploads/a.jpg","genres":["Bilim ve Kültür"],"metadata":{"feed_source":"sarkac"}}]'::jsonb);
select upsert_media_batch('feeds', '[{"external_id":"feed:q1","type":"article","title":"Quanta yazısı","original_title":"Quanta Magazine","year":2026,"poster_url":"https://q/a.jpg","genres":["Bilim"],"metadata":{"feed_source":"quanta"}}]'::jsonb);

-- Migration'ın gövdesi.
update media_items set poster_url = null where metadata->>'feed_source' = 'sarkac' and poster_url is not null;

select is((select poster_url from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'feed:s1'),
          null, 'Sarkaç görseli silindi');
select is((select poster_url from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'feed:q1'),
          'https://q/a.jpg', 'diğer yayınlara dokunulmadı');

-- Raf yenilenince kaynak kapak göndermiyor: boş kalır.
select upsert_media_batch('feeds', '[{"external_id":"feed:s1","type":"article","title":"Sarkaç yazısı","original_title":"Sarkaç","year":2026,"poster_url":null,"genres":["Bilim ve Kültür"],"metadata":{"feed_source":"sarkac"}}]'::jsonb);
select is((select poster_url from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'feed:s1'),
          null, 'yeniden yazımda boş kalır');

select * from finish();
rollback;
