-- Steam inceleme özeti (20261214050000_steam_reviews): gece işi listesi, yazma, eski özeti koruma, yetki.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select upsert_media_batch('igdb', '[{"external_id":"game:t1","type":"game","title":"G","original_title":null,"year":2020,"poster_url":null,"genres":[],"metadata":{"steam_appid":620}}]'::jsonb);
select upsert_media_batch('igdb', '[{"external_id":"game:t2","type":"game","title":"H","original_title":null,"year":2020,"poster_url":null,"genres":[],"metadata":{}}]'::jsonb);

select is((select count(*)::int from games_needing_steam_reviews(500) g join external_ids e on e.media_id = g.id
           where e.external_id = 'game:t1'), 1, 'Steam kimlikli oyun listede');
select is((select count(*)::int from games_needing_steam_reviews(500) g join external_ids e on e.media_id = g.id
           where e.external_id = 'game:t2'), 0, 'Steam kimliği olmayan oyun listede değil');

select set_steam_reviews((select media_id from external_ids where external_id = 'game:t1'), '{"positive_pct":99,"total":1000}');
select is((select (metadata->'steam_reviews'->>'positive_pct')::int from media_items m
           join external_ids e on e.media_id = m.id where e.external_id = 'game:t1'), 99, 'özet yazıldı');
select is((select count(*)::int from games_needing_steam_reviews(500) g join external_ids e on e.media_id = g.id
           where e.external_id = 'game:t1'), 0, 'yazılan oyun 30 gün listeden çıkar');

-- Steam yanıt vermezse eski özet kalır.
select set_steam_reviews((select media_id from external_ids where external_id = 'game:t1'), null);
select is((select (metadata->'steam_reviews'->>'positive_pct')::int from media_items m
           join external_ids e on e.media_id = m.id where e.external_id = 'game:t1'), 99, 'boş yanıt özeti silmez');

select ok(not has_function_privilege('authenticated', 'set_steam_reviews(uuid, jsonb)', 'execute'), 'istemci yazamaz');

select * from finish();
rollback;
