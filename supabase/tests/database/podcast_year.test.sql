-- Podcast başlangıç yılı (20261214040000_podcast_start_year): upsert yılı ezmez, gece işi yardımcıları.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select upsert_media_batch('itunes', '[{"external_id":"podcast:1","type":"podcast","title":"P","original_title":null,"year":null,"poster_url":null,"genres":["Haber"],"metadata":{"feed_url":"https://example.com/rss","episode_count":10}}]'::jsonb);
select is((select count(*)::int from podcasts_missing_year(10) m join external_ids e on e.media_id = m.id
           where e.external_id = 'podcast:1'), 1, 'yılsız podcast gece işi listesinde');

select set_podcast_year((select media_id from external_ids where external_id = 'podcast:1'), 2015);
select is((select year from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'podcast:1'),
          2015, 'yıl yazıldı');
select is((select count(*)::int from podcasts_missing_year(10) m join external_ids e on e.media_id = m.id
           where e.external_id = 'podcast:1'), 0, 'yılı olan listeden çıkar');

-- Arama aynı podcasti yılsız yeniden yazınca yıl korunur.
select upsert_media_batch('itunes', '[{"external_id":"podcast:1","type":"podcast","title":"P2","original_title":null,"year":null,"poster_url":null,"genres":["Haber"],"metadata":{}}]'::jsonb);
select is((select year from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'podcast:1'),
          2015, 'upsert yılı ezmez');

-- Yıl bulunamazsa yalnızca denendi işareti düşer (30 gün listede görünmez).
select upsert_media_batch('itunes', '[{"external_id":"podcast:2","type":"podcast","title":"Q","original_title":null,"year":null,"poster_url":null,"genres":[],"metadata":{"feed_url":"https://example.com/q"}}]'::jsonb);
select set_podcast_year((select media_id from external_ids where external_id = 'podcast:2'), null);
select is((select count(*)::int from podcasts_missing_year(10) m join external_ids e on e.media_id = m.id
           where e.external_id = 'podcast:2'), 0, 'denenen podcast 30 gün beklenir');

select ok(not has_function_privilege('authenticated', 'set_podcast_year(uuid, int)', 'execute'),
          'istemci yıl yazamaz');

select * from finish();
rollback;
