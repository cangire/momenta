-- Kaldırılan içeriğin kopyası 30 günde silinir (20261225200000_moderation_copy_purge); kayıt ve bekleyen itiraz durur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000c900a', 'mp-a@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000c900a', 'mp_a') on conflict (id) do update set username = excluded.username;
insert into moderation_log (id, target_type, target_id, target_user, action, reason, snapshot, created_at) values
  ('90000000-0000-0000-0000-0000000c9001', 'comment', gen_random_uuid(), '00000000-0000-0000-0000-0000000c900a', 'removed', 'hakaret', '{"body": "eski"}', now() - interval '31 days'),
  ('90000000-0000-0000-0000-0000000c9002', 'comment', gen_random_uuid(), '00000000-0000-0000-0000-0000000c900a', 'removed', 'hakaret', '{"body": "yeni"}', now() - interval '29 days'),
  ('90000000-0000-0000-0000-0000000c9003', 'comment', gen_random_uuid(), '00000000-0000-0000-0000-0000000c900a', 'removed', 'hakaret', '{"body": "itirazlı"}', now() - interval '31 days');
insert into moderation_appeals (log_id, user_id, reason) values
  ('90000000-0000-0000-0000-0000000c9003', '00000000-0000-0000-0000-0000000c900a', 'Hata olduğunu düşünüyorum');

select is(moderation_purge_copies(), 1, 'yalnızca süresi dolan kopya');
select is((select row(snapshot, reason)::text from moderation_log where id = '90000000-0000-0000-0000-0000000c9001'), '({},hakaret)', 'kopya gider, karar kaydı kalır');
select is((select snapshot->>'body' from moderation_log where id = '90000000-0000-0000-0000-0000000c9002'), 'yeni', '30 günden yeni kopya durur');
select is((select snapshot->>'body' from moderation_log where id = '90000000-0000-0000-0000-0000000c9003'), 'itirazlı', 'bekleyen itirazın kopyası durur');
update moderation_appeals set status = 'rejected' where log_id = '90000000-0000-0000-0000-0000000c9003';
select is(moderation_purge_copies(), 1, 'itiraz sonuçlanınca o da silinir');
select ok(not has_function_privilege('authenticated', 'moderation_purge_copies()', 'execute'), 'kullanıcı çalıştıramaz');

select * from finish();
rollback;
