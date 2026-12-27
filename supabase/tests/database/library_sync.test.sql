-- Kütüphanede yalnızca değişenler okunur (20261227170000): kendi değişikliklerim gelir, silinen toplamdan düşer, tablo
-- doğrudan okunamaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000008a001', 'ls-me@test.local'),
  ('00000000-0000-0000-0000-00000008a002', 'ls-other@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000008a001', 'ls_me'),
  ('00000000-0000-0000-0000-00000008a002', 'ls_other')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title) values
  ('10000000-0000-0000-0000-00000008a101', 'movie', 'LS 1'),
  ('10000000-0000-0000-0000-00000008a102', 'tv', 'LS 2');
insert into user_library (user_id, media_id, status) values
  ('00000000-0000-0000-0000-00000008a001', '10000000-0000-0000-0000-00000008a101', 'planned'),
  ('00000000-0000-0000-0000-00000008a001', '10000000-0000-0000-0000-00000008a102', 'in_progress'),
  ('00000000-0000-0000-0000-00000008a002', '10000000-0000-0000-0000-00000008a101', 'planned');
update library_changes set changed_at = now() - interval '1 day';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000008a001","role":"authenticated"}', true);
select is(library_sync()->'total', '2'::jsonb, 'toplam yalnızca benim kayıtlarım');
select is(library_sync(now() - interval '1 hour')->'changed', '[]'::jsonb, 'değişmediyse boş');
update user_library set progress_season = 1, progress_episode = 3
  where media_id = '10000000-0000-0000-0000-00000008a102' and user_id = '00000000-0000-0000-0000-00000008a001';
select is(library_sync(now() - interval '1 hour')->'changed', '["10000000-0000-0000-0000-00000008a102"]'::jsonb,
  'bölüm işaretlemek de sayılır');
delete from user_library
  where media_id = '10000000-0000-0000-0000-00000008a102' and user_id = '00000000-0000-0000-0000-00000008a001';
select is(library_sync(now() - interval '1 hour') - 'now', '{"total": 1, "changed": []}'::jsonb,
  'silinen değişenlerde kalmaz, toplam düşer');
select throws_ok('select * from library_changes', '42501', null, 'tablo doğrudan okunamaz');
reset role;
select is((select count(*)::int from library_changes where user_id = '00000000-0000-0000-0000-00000008a002'), 1,
  'başkasının kaydı etkilenmez');
select ok(not has_function_privilege('anon', 'library_sync(timestamptz)', 'execute'), 'oturumsuz çağrılamaz');

select * from finish();
rollback;
