-- Momenta puanı (20261214030000_momenta_ratings): eşik, gizli hesap hariç, yetki.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into media_items (id, type, title) values
  ('00000000-0000-0000-0000-00000000f001', 'music', 'Yeterli oy'),
  ('00000000-0000-0000-0000-00000000f002', 'music', 'Az oy');
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'mr' || i || '@test.local'
  from generate_series(1, 7) i;
insert into profiles (id, username, is_private)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'mr_user' || i, i = 7
  from generate_series(1, 7) i;
-- f001: 6 açık hesap (8,8,8,9,9,10) + 1 gizli hesap (1, sayılmamalı). f002: 4 oy (eşiğin altında).
insert into user_library (user_id, media_id, status, rating)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, '00000000-0000-0000-0000-00000000f001',
         'completed', (array[8, 8, 8, 9, 9, 10, 1])[i]
  from generate_series(1, 7) i;
insert into user_library (user_id, media_id, status, rating)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, '00000000-0000-0000-0000-00000000f002',
         'completed', 7
  from generate_series(1, 4) i;

select is(
  (select rating from momenta_ratings(array['00000000-0000-0000-0000-00000000f001'::uuid])), 8.7,
  'ortalama gizli hesabın puanı olmadan');
select is(
  (select votes from momenta_ratings(array['00000000-0000-0000-0000-00000000f001'::uuid])), 6, 'oy sayısı');
select is(
  (select count(*)::int from momenta_ratings(array['00000000-0000-0000-0000-00000000f002'::uuid])), 0,
  '5 oydan azsa dönmez');
select ok(not has_function_privilege('anon', 'momenta_ratings(uuid[])', 'execute'), 'anon çağıramaz');
select ok(has_function_privilege('authenticated', 'momenta_ratings(uuid[])', 'execute'), 'authenticated çağırabilir');

select * from finish();
rollback;
