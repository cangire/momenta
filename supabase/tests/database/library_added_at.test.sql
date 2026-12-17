-- Kütüphane ekleme tarihi (20261220090000_library_added_at): eklemede yazılır, durum / puan güncellemesi ve
-- upsert onu değiştirmez.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000009a001', 'la@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-00000009a001', 'la_user')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title) values ('10000000-0000-0000-0000-00000009b001', 'movie', 'LA Film');

insert into user_library (user_id, media_id, status, updated_at)
values ('00000000-0000-0000-0000-00000009a001', '10000000-0000-0000-0000-00000009b001', 'planned', '2026-01-01');

select isnt((select added_at from user_library where media_id = '10000000-0000-0000-0000-00000009b001'), null,
            'eklemede ekleme tarihi yazılır');

create temp table before_added as
  select added_at from user_library where media_id = '10000000-0000-0000-0000-00000009b001';

update user_library set status = 'completed', rating = 9, updated_at = now()
where media_id = '10000000-0000-0000-0000-00000009b001';
select is((select added_at from user_library where media_id = '10000000-0000-0000-0000-00000009b001'),
          (select added_at from before_added), 'durum ve puan değişince ekleme tarihi değişmez');

insert into user_library (user_id, media_id, status)
values ('00000000-0000-0000-0000-00000009a001', '10000000-0000-0000-0000-00000009b001', 'in_progress')
on conflict (user_id, media_id) do update set status = excluded.status, updated_at = now();
select is((select added_at from user_library where media_id = '10000000-0000-0000-0000-00000009b001'),
          (select added_at from before_added), 'upsert ekleme tarihini korur');

select col_not_null('public', 'user_library', 'added_at', 'ekleme tarihi boş olamaz');

select * from finish();
rollback;
