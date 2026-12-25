-- Yöneticinin iki adımlı girişi (20261226100000_admin_mfa): uygulama kuruluysa kodsuz oturum yönetici sayılmaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000af001', 'mfa-a@test.local'),
  ('00000000-0000-0000-0000-0000000af002', 'mfa-b@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-0000000af001', 'mfa_a'), ('00000000-0000-0000-0000-0000000af002', 'mfa_b')
on conflict (id) do update set username = excluded.username;
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000af001');

create function pg_temp.as_user(p uuid, p_aal text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000af001', 'aal1');
select ok(is_admin(), 'kurulum yokken yönetici eskisi gibi');
select is(admin_access(), 'setup', 'kurulum yok');

insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, secret)
values ('00000000-0000-0000-0000-0000000af0f1', '00000000-0000-0000-0000-0000000af001', 'totp', 'unverified', now(), now(), 'x');
select ok(is_admin(), 'yarım kurulum yöneticiyi dışarıda bırakmaz');

update auth.mfa_factors set status = 'verified' where id = '00000000-0000-0000-0000-0000000af0f1';
select ok(not is_admin(), 'kodsuz oturum yönetici değil');
select is(admin_access(), 'code', 'kod istenir');
select throws_ok($$ select admin_set('mfa_b', true) $$, '42501', null, 'kodsuz oturum yönetici ekleyemez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000af001', 'aal2');
select ok(is_admin(), 'kod girilince yönetici');
select is(admin_access(), 'ok', 'kod girildi');

select pg_temp.as_user('00000000-0000-0000-0000-0000000af002', 'aal2');
select ok(not is_admin() and admin_access() = 'none', 'yönetici olmayan kodla da yönetici olmaz');

select * from finish();
rollback;
