-- Kütüphane izleme platformu (20261221100000_library_watch_provider): isteğe bağlı, 40 karakteri aşamaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000009c001', 'wp@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-00000009c001', 'wp_user')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title) values ('10000000-0000-0000-0000-00000009d001', 'tv', 'WP Dizi');

select lives_ok(
  $$ insert into user_library (user_id, media_id, status) values
     ('00000000-0000-0000-0000-00000009c001', '10000000-0000-0000-0000-00000009d001', 'in_progress') $$,
  'platform seçmeden eklenir'
);
select lives_ok(
  $$ update user_library set watch_provider = 'Netflix'
     where user_id = '00000000-0000-0000-0000-00000009c001' $$,
  'platform yazılır'
);
select throws_ok(
  $$ update user_library set watch_provider = repeat('x', 41)
     where user_id = '00000000-0000-0000-0000-00000009c001' $$,
  '23514',
  null,
  '40 karakterden uzun olamaz'
);

select * from finish();
rollback;
