-- Eski Sarkaç özetleri 300 karaktere kısaltılır; kısa olanlara ve diğer yayınlara dokunulmaz
-- (20261220010000_sarkac_short_summaries).
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select upsert_media_batch('feeds', jsonb_build_array(
  jsonb_build_object('external_id','feed:s1','type','article','title','Uzun','original_title','Sarkaç','year',2026,'poster_url',null,'genres',jsonb_build_array('Bilim ve Kültür'),'metadata',jsonb_build_object('feed_source','sarkac','overview',repeat('a', 600))),
  jsonb_build_object('external_id','feed:s2','type','article','title','Kısa','original_title','Sarkaç','year',2026,'poster_url',null,'genres',jsonb_build_array('Bilim ve Kültür'),'metadata',jsonb_build_object('feed_source','sarkac','overview',repeat('b', 300) || '…')),
  jsonb_build_object('external_id','feed:q1','type','article','title','Quanta','original_title','Quanta Magazine','year',2026,'poster_url',null,'genres',jsonb_build_array('Bilim'),'metadata',jsonb_build_object('feed_source','quanta','overview',repeat('c', 600)))
));

-- Migration'ın gövdesi.
update media_items
set metadata = jsonb_set(metadata, '{overview}', to_jsonb(rtrim(left(metadata->>'overview', 300)) || '…'))
where metadata->>'feed_source' = 'sarkac' and length(metadata->>'overview') > 301;

select is((select metadata->>'overview' from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'feed:s1'),
          repeat('a', 300) || '…', 'uzun Sarkaç özeti kısaltıldı');
select is((select metadata->>'overview' from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'feed:s2'),
          repeat('b', 300) || '…', 'zaten kısa olana dokunulmadı');
select is((select length(metadata->>'overview') from media_items m join external_ids e on e.media_id = m.id where e.external_id = 'feed:q1'),
          600, 'diğer yayınlara dokunulmadı');

select * from finish();
rollback;
