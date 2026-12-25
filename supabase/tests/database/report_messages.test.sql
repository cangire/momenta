-- Mesaj şikâyeti (20261225180000_report_messages): yalnızca mesajı görebilen şikâyet eder, kopyayı yalnızca yönetici görür,
-- içerik şikâyet edene görünmez; yaptırım kişinin mesaj göndermesini durdurur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000d500a', 'rm-a@test.local'), ('00000000-0000-0000-0000-0000000d500b', 'rm-b@test.local'), ('00000000-0000-0000-0000-0000000d500c', 'rm-c@test.local'), ('00000000-0000-0000-0000-0000000d500d', 'rm-d@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000d500a', 'rm_a'), ('00000000-0000-0000-0000-0000000d500b', 'rm_b'), ('00000000-0000-0000-0000-0000000d500c', 'rm_c'), ('00000000-0000-0000-0000-0000000d500d', 'rm_admin')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values
  ('10000000-0000-0000-0000-0000000d5001', 'movie', 'RM Film', '{Drama}', '{}');
insert into follows (follower_id, following_id) values ('00000000-0000-0000-0000-0000000d500a', '00000000-0000-0000-0000-0000000d500b'), ('00000000-0000-0000-0000-0000000d500b', '00000000-0000-0000-0000-0000000d500a');
insert into recommendations (id, from_user, to_user, media_id) values
  ('40000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500a', '00000000-0000-0000-0000-0000000d500b', '10000000-0000-0000-0000-0000000d5001');
insert into recommendation_messages (id, recommendation_id, sender_id, body) values
  ('50000000-0000-0000-0000-0000000d5001', '40000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500a', 'kötü söz');
insert into chat_groups (id, name, created_by) values ('60000000-0000-0000-0000-0000000d5001', 'RM grup', '00000000-0000-0000-0000-0000000d500a');
insert into chat_group_members (group_id, user_id, role) values
  ('60000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500a', 'owner'), ('60000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500b', 'member');
insert into chat_group_messages (id, group_id, sender_id, body) values
  ('70000000-0000-0000-0000-0000000d5001', '60000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500a', 'grupta kötü söz');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000d500c');
select throws_ok($$select report_message('50000000-0000-0000-0000-0000000d5001', false, 'Spam')$$, 'P0001', 'message_not_found', 'sohbette olmayan şikâyet edemez');
select throws_ok($$select report_message('70000000-0000-0000-0000-0000000d5001', true, 'Spam')$$, 'P0001', 'message_not_found', 'grupta olmayan şikâyet edemez');
select throws_ok($$insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-0000000d500c', 'message', '50000000-0000-0000-0000-0000000d5001', 'x')$$,
  '42501', null, 'doğrudan tabloya mesaj şikâyeti yazılamaz');
select lives_ok($$insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-0000000d500c', 'user', '00000000-0000-0000-0000-0000000d500b', 'x')$$, 'diğer şikâyetler eskisi gibi');
select pg_temp.as_user('00000000-0000-0000-0000-0000000d500a');
select throws_ok($$select report_message('50000000-0000-0000-0000-0000000d5001', false, 'Spam')$$, 'P0001', 'message_not_found', 'kendi mesajı şikâyet edilmez');

select pg_temp.as_user('00000000-0000-0000-0000-0000000d500b');
select lives_ok($$select report_message('50000000-0000-0000-0000-0000000d5001', false, 'Taciz')$$, 'alıcı şikâyet eder');
select lives_ok($$select report_message('50000000-0000-0000-0000-0000000d5001', false, 'Taciz')$$, 'ikinci kez hata vermez');
select lives_ok($$select report_message('70000000-0000-0000-0000-0000000d5001', true, 'Taciz')$$, 'grup mesajı şikâyet edilir');
select is((select count(*)::int from my_reported_messages()), 2, 'şikâyet ettikleri bir kez sayılır');
select is((select row(last_message, last_reported)::text from my_recommendation_threads()), '(🚫,t)', 'listede içerik görünmez');
select is((select row(last_message, last_reported)::text from my_groups()), '(🚫,t)', 'grup listesinde de');
select is((select count(*)::int from notifications where body like '%kötü söz%'), 0, 'bildiriminde metin kalmaz');
select is((select count(*)::int from reported_messages), 0, 'kopyayı şikâyet eden göremez');
select throws_ok($$select admin_sanction(gen_random_uuid(), 'mute')$$, 'P0001', 'Yetkisiz', 'yönetici olmayan yaptırım uygulayamaz');

select pg_temp.as_user('00000000-0000-0000-0000-0000000d500a');
select is((select row(last_message, last_reported)::text from my_recommendation_threads()), '("kötü söz",f)', 'gönderen bir şey fark etmez');
select is((select count(*)::int from my_reported_messages()), 0, 'gönderen şikâyet edildiğini göremez');
select lives_ok($$select delete_message('50000000-0000-0000-0000-0000000d5001', false)$$, 'gönderen sonradan siler');
reset role;
select is((select snapshot->>'body' from reported_messages rm join reports r on r.id = rm.report_id where r.target_type = 'message'), 'kötü söz',
  'silinse de inceleme kopyası durur');

insert into admins (user_id) values ('00000000-0000-0000-0000-0000000d500d');
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000d500d');
select is((select row(target_username, review_body)::text from admin_reports() where target_type = 'message'), '(rm_a,"kötü söz")', 'yönetici mesajı ve göndereni görür');
select lives_ok($$select admin_sanction((select id from admin_reports() where target_type = 'message'), 'mute')$$, 'kısıtlar');
select is((select count(*)::int from admin_reports() where target_type = 'message'), 0, 'şikâyet kapanır');
select lives_ok($$select admin_remove_reported((select id from admin_reports() where target_type = 'group_message'))$$, 'grup mesajını kaldırır');
reset role;
select is((select row(body, deleted_at is not null)::text from chat_group_messages where id = '70000000-0000-0000-0000-0000000d5001'), '(🚫,t)', 'grup mesajı herkesten kalkar');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000d500a');
select throws_ok($$insert into recommendation_messages (recommendation_id, sender_id, body) values ('40000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500a', 'yine ben')$$,
  'P0001', 'messaging_restricted', 'kısıtlı kişi mesaj gönderemez');
reset role;
update message_mutes set until = now() - interval '1 minute';
set local role authenticated;
select lives_ok($$insert into recommendation_messages (recommendation_id, sender_id, body) values ('40000000-0000-0000-0000-0000000d5001', '00000000-0000-0000-0000-0000000d500a', 'süre doldu')$$,
  'süre dolunca gönderir');
reset role;

select * from finish();
rollback;
