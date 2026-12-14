-- upsert_media_batch: boş tür / kapak var olanı silmez; YouTube her yenilemede kaynaktaki haliyle yazılır
-- (20261215000000_upsert_keep_genres).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- Detay sayfası ya da gece işi tür ve kapak yazmış bir çizgi roman, sonra aramada türsüz / kapaksız geliyor.
select upsert_media_batch('applebooks', '[{"external_id":"comic:c1","type":"comic","title":"Saga","original_title":null,"year":2012,"poster_url":"https://x/a.jpg","genres":["Bilim Kurgu"],"metadata":{}}]'::jsonb);
select upsert_media_batch('applebooks', '[{"external_id":"comic:c1","type":"comic","title":"Saga","original_title":null,"year":2012,"poster_url":null,"genres":[],"metadata":{}}]'::jsonb);
select is((select genres from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'comic:c1'),
          array['Bilim Kurgu'], 'boş tür var olanı silmez');
select is((select poster_url from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'comic:c1'),
          'https://x/a.jpg', 'boş kapak var olanı silmez');

-- Kaynak yeni tür / kapak verirse yazılır.
select upsert_media_batch('applebooks', '[{"external_id":"comic:c1","type":"comic","title":"Saga","original_title":null,"year":2012,"poster_url":"https://x/b.jpg","genres":["Fantastik"],"metadata":{}}]'::jsonb);
select is((select genres || array[poster_url] from media_items m join external_ids e on e.media_id = m.id
           where e.external_id = 'comic:c1'), array['Fantastik','https://x/b.jpg'], 'yeni değer yazılır');

-- YouTube: konusu kalmayan kanalın eski türü silinir (30 gün kuralı).
select upsert_media_batch('youtube', '[{"external_id":"ytc:UC1","type":"youtube","title":"K","original_title":null,"year":2013,"poster_url":"https://y/1.jpg","genres":["Oyun"],"metadata":{"yt_kind":"channel"}}]'::jsonb);
select upsert_media_batch('youtube', '[{"external_id":"ytc:UC1","type":"youtube","title":"K","original_title":null,"year":2013,"poster_url":"https://y/1.jpg","genres":[],"metadata":{"yt_kind":"channel"}}]'::jsonb);
select is((select cardinality(genres) from media_items m join external_ids e on e.media_id = m.id
           where e.external_id = 'ytc:UC1'), 0, 'YouTube türü kaynaktaki gibi yazılır');

-- 30 günü geçip yenilenemeyen YouTube kaydında tür de silinir.
select upsert_media_batch('youtube', '[{"external_id":"ytc:UC2","type":"youtube","title":"E","original_title":null,"year":2013,"poster_url":"https://y/2.jpg","genres":["Müzik"],"metadata":{"yt_kind":"channel","yt_fetched_at":"2026-01-01T00:00:00Z"}}]'::jsonb);
select ok(youtube_purge_stale() >= 1, 'eski YouTube kaydı temizlendi');
select is((select cardinality(genres)::text || coalesce(poster_url, 'null') from media_items m join external_ids e on e.media_id = m.id
           where e.external_id = 'ytc:UC2'), '0null', 'temizlenen kayıtta tür ve kapak yok');

select * from finish();
rollback;
