-- Momo'nun saklanan cümleleri (20270101120000_momo_lines): yalnızca sunucu erişir, bildirilen cümle silinir.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000b1e02', 'momo-a@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000b1e02', 'momo_a')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title) values ('00000000-0000-0000-0000-0000000b1e03', 'movie', 'Momo denemesi');
insert into momo_lines (media_id, lang, kind, line) values
  ('00000000-0000-0000-0000-0000000b1e03', 'tr', 'completed', 'Vazo kendi kendine düştü.'),
  ('00000000-0000-0000-0000-0000000b1e03', 'tr', 'completed', 'Kutu benim, tartışmam.');

select lives_ok(
  $$insert into momo_lines (media_id, lang, kind, season, line) values
    ('00000000-0000-0000-0000-0000000b1e03', 'tr', 'progress', 1, 'Minder aynı.'),
    ('00000000-0000-0000-0000-0000000b1e03', 'tr', 'progress', 2, 'Minder aynı.')$$,
  'cümle sezona göre ayrı saklanır');
select throws_ok(
  $$insert into momo_lines (media_id, lang, kind, season, line) values
    ('00000000-0000-0000-0000-0000000b1e03', 'tr', 'progress', 2, 'Minder aynı.')$$,
  '23505', null, 'aynı sezonda aynı cümle iki kez saklanmaz');
delete from momo_lines where kind = 'progress';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000b1e02","role":"authenticated"}', true);
select throws_ok('select * from momo_lines', '42501', null, 'kullanıcı cümleleri doğrudan okuyamaz');
select throws_ok(
  $$insert into momo_lines (media_id, lang, kind, line) values
    ('00000000-0000-0000-0000-0000000b1e03', 'tr', 'completed', 'Uydurma cümle')$$,
  '42501', null, 'kullanıcı cümle ekleyemez');
select lives_ok(
  $$insert into feedback (kind, body, context) values
    ('other', E'[AI · momo] offensive\n\nVazo kendi kendine düştü.', '{"ai":"momo"}')$$,
  'kullanıcı cümleyi bildirir');
select lives_ok(
  $$insert into feedback (kind, body, context) values
    ('other', E'[AI · assistant] wrong\n\nKutu benim, tartışmam.', '{"ai":"assistant"}')$$,
  'başka özelliğin bildirimi');
reset role;

select results_eq('select line from momo_lines where media_id = ''00000000-0000-0000-0000-0000000b1e03''',
  array['Kutu benim, tartışmam.'], 'yalnızca bildirilen Momo cümlesi silinir');
delete from media_items where id = '00000000-0000-0000-0000-0000000b1e03';
select is((select count(*)::int from momo_lines where media_id = '00000000-0000-0000-0000-0000000b1e03'), 0,
  'eser silinince cümleleri de gider');

select * from finish();
rollback;
