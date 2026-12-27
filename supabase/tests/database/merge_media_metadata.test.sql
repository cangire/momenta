-- Ek bilgi parça parça yazılır (20261227160000): diğer alanlar kalır, istenen alan silinir; yalnızca sunucu çağırabilir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into media_items (id, type, title, metadata) values
  ('10000000-0000-0000-0000-00000007a101', 'movie', 'MM Film', '{"a": 1, "b": {"x": 1}, "eski": true}');
select merge_media_metadata('10000000-0000-0000-0000-00000007a101', '{"b": {"y": 2}, "c": null}', '{eski}');
select is((select metadata from media_items where id = '10000000-0000-0000-0000-00000007a101'),
  '{"a": 1, "b": {"y": 2}, "c": null}'::jsonb, 'yalnızca verilen alanlar değişir');
select merge_media_metadata('10000000-0000-0000-0000-00000007a101', '{"d": 1}');
select is((select metadata->'a' from media_items where id = '10000000-0000-0000-0000-00000007a101'), '1'::jsonb,
  'başka işlevin yazdığı kalır');
select ok(not has_function_privilege('authenticated', 'merge_media_metadata(uuid, jsonb, text[])', 'execute'),
  'kullanıcı çağıramaz');
select ok(not has_function_privilege('anon', 'merge_media_metadata(uuid, jsonb, text[])', 'execute'),
  'oturumsuz çağrılamaz');

select * from finish();
rollback;
