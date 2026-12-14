-- Fonksiyon güvenlik temizliği (20261214010000_function_hygiene): yeni migration'lar da bu kurala uymalı.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'public fonksiyonlarının hepsinde search_path sabit');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'tetikleyici fonksiyonları anon / authenticated tarafından çağrılamaz');

-- Tetikleyiciler izin kaldırıldıktan sonra da çalışır: authenticated rolüyle bir profil satırı yazılınca
-- (BEFORE tetikleyicisi check_username vb.) hata çıkmamalı.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'hy@test.local');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
select lives_ok(
  $$insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000000e1', 'hygiene_user')$$,
  'tetikleyicili tabloya authenticated yazabiliyor');
reset role;

select * from finish();
rollback;
