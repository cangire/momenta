-- Grup fotoğrafı (20261227180000): yalnızca kurucu ve yönetici koyar, yalnızca üyeler ve şikâyet edilince Momenta yöneticisi
-- görür; şikâyetle kaldırılır, sahipsiz dosya gece temizliğine düşer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f070a', 'gp-a@test.local'), ('00000000-0000-0000-0000-0000000f070b', 'gp-b@test.local'), ('00000000-0000-0000-0000-0000000f070c', 'gp-c@test.local'), ('00000000-0000-0000-0000-0000000f070d', 'gp-d@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000f070a', 'gp_kurucu'), ('00000000-0000-0000-0000-0000000f070b', 'gp_uye'), ('00000000-0000-0000-0000-0000000f070c', 'gp_yabanci'), ('00000000-0000-0000-0000-0000000f070d', 'gp_admin')
on conflict (id) do update set username = excluded.username;
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000f070d');
insert into media_items (id, type, title, poster_url) values ('10000000-0000-0000-0000-0000000f0701', 'movie', 'GP Film', 'https://p/1.jpg');
insert into chat_groups (id, name) values ('60000000-0000-0000-0000-0000000f0701', 'GP grup');
insert into chat_group_members (group_id, user_id, role) values ('60000000-0000-0000-0000-0000000f0701', '00000000-0000-0000-0000-0000000f070a', 'owner'), ('60000000-0000-0000-0000-0000000f0701', '00000000-0000-0000-0000-0000000f070b', 'member');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant insert, select, delete on storage.objects to authenticated;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000f070b');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('group-photos', '60000000-0000-0000-0000-0000000f0701/00000000-0000-0000-0000-0000000f070b-1.jpg')$$, '42501', null, 'üye dosya yükleyemez');
select throws_ok($$select set_group_photo('60000000-0000-0000-0000-0000000f0701', null, '10000000-0000-0000-0000-0000000f0701')$$, 'P0001', 'not_group_admin', 'üye kapak seçemez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000f070a');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('group-photos', '60000000-0000-0000-0000-0000000f0701/00000000-0000-0000-0000-0000000f070a-1.jpg')$$, 'kurucu yükler');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('group-photos', '60000000-0000-0000-0000-0000000f0701/00000000-0000-0000-0000-0000000f070b-1.jpg')$$, '42501', null, 'başkasının adıyla yüklenemez');
select throws_ok($$select set_group_photo('60000000-0000-0000-0000-0000000f0701', 'baska/00000000-0000-0000-0000-0000000f070a-1.jpg')$$, 'P0001', 'invalid_photo', 'başka klasördeki dosya konamaz');
select lives_ok($$select set_group_photo('60000000-0000-0000-0000-0000000f0701', '60000000-0000-0000-0000-0000000f0701/00000000-0000-0000-0000-0000000f070a-1.jpg')$$, 'kurucu fotoğraf koyar');
select is((select photo_mine from my_groups()), true, 'koyana kendi fotoğrafı');
select throws_ok($$select report_group_photo('60000000-0000-0000-0000-0000000f0701', 'Spam')$$, 'P0001', 'photo_not_found', 'kendi fotoğrafını şikâyet edemez');
select throws_ok($$update chat_groups set photo_path = null$$, '42501', null, 'sütun doğrudan yazılamaz');

select pg_temp.as_user('00000000-0000-0000-0000-0000000f070c');
select is((select count(*)::int from storage.objects where bucket_id = 'group-photos'), 0, 'yabancı görmez');
select throws_ok($$select report_group_photo('60000000-0000-0000-0000-0000000f0701', 'Spam')$$, 'P0001', 'photo_not_found', 'yabancı şikâyet edemez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000f070d');
select is((select count(*)::int from storage.objects where bucket_id = 'group-photos'), 0, 'şikâyet yokken Momenta yöneticisi de görmez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000f070b');
select is((select count(*)::int from storage.objects where bucket_id = 'group-photos'), 1, 'üye görür');
select lives_ok($$select report_group_photo('60000000-0000-0000-0000-0000000f0701', 'Uygunsuz içerik')$$, 'üye şikâyet eder');
select throws_ok($$insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-0000000f070b', 'group_photo', '60000000-0000-0000-0000-0000000f0701', 'x')$$, '42501', null, 'şikâyet yalnızca fonksiyonla');

select pg_temp.as_user('00000000-0000-0000-0000-0000000f070d');
select is((select count(*)::int from storage.objects where bucket_id = 'group-photos'), 1, 'şikâyet edilince Momenta yöneticisi görür');
select is((select target_username || ' ' || review_body || ' ' || meme_image from admin_reports() where target_id = '60000000-0000-0000-0000-0000000f0701'),
  'gp_kurucu GP grup 60000000-0000-0000-0000-0000000f0701/00000000-0000-0000-0000-0000000f070a-1.jpg', 'kuyrukta koyan kişi, grup ve dosya');
select admin_remove_reported((select id from admin_reports() where target_id = '60000000-0000-0000-0000-0000000f0701'));

reset role;
select is((select photo_path from chat_groups where id = '60000000-0000-0000-0000-0000000f0701'), null, 'kaldırılınca gruptan kalkar');
update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'group-photos';
select is((select count(*)::int from orphan_storage_objects(500) where bucket_id = 'group-photos'), 1, 'sahipsiz dosya temizliğe düşer');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000f070a');
select set_group_photo('60000000-0000-0000-0000-0000000f0701', null, '10000000-0000-0000-0000-0000000f0701');
select is((select cover_title || ' ' || cover_poster from my_groups()), 'GP Film https://p/1.jpg', 'eser kapağı seçilir');

select * from finish();
rollback;
