-- Oyunlarda Steam mağazasından eksik tür / yıl (20261214060000_game_store_fill).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select upsert_media_batch('igdb', '[{"external_id":"game:s1","type":"game","title":"Bos","original_title":null,"year":null,"poster_url":null,"genres":[],"metadata":{"steam_appid":10}}]'::jsonb);
select upsert_media_batch('igdb', '[{"external_id":"game:s2","type":"game","title":"Dolu","original_title":null,"year":2015,"poster_url":null,"genres":["Bulmaca"],"metadata":{"steam_appid":20}}]'::jsonb);

select is((select needs_info from games_needing_steam_reviews(500) g join external_ids e on e.media_id = g.id
           where e.external_id = 'game:s1'), true, 'türü / yılı eksik oyun işaretli');
select is((select needs_info from games_needing_steam_reviews(500) g join external_ids e on e.media_id = g.id
           where e.external_id = 'game:s2'), false, 'dolu oyun işaretsiz');

select set_game_store_info((select media_id from external_ids where external_id = 'game:s1'), array['Aksiyon','Macera'], 2011);
select is((select genres from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'game:s1'),
          array['Aksiyon','Macera'], 'eksik tür yazıldı');
select is((select year from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'game:s1'),
          2011, 'eksik yıl yazıldı');

select set_game_store_info((select media_id from external_ids where external_id = 'game:s2'), array['Aksiyon'], 2020);
select is((select genres || array[year::text] from media_items m join external_ids e on e.media_id = m.id
           where e.external_id = 'game:s2'), array['Bulmaca','2015'], 'var olan tür ve yıl ezilmez');

select ok(not has_function_privilege('authenticated', 'set_game_store_info(uuid, text[], int)', 'execute'),
          'istemci yazamaz');

select * from finish();
rollback;
