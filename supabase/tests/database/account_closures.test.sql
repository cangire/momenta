-- Hesap dondurma / kapatma (20261225210000_account_closures): giriş ve yazma kapanır, içerik gizlenir, e-posta
-- engellenir; yeniden açınca hepsi döner. Yalnızca yönetici.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000ac00a', 'ac-a@test.local'), ('00000000-0000-0000-0000-0000000ac00b', 'ac-b@test.local'), ('00000000-0000-0000-0000-0000000ac00d', 'ac-d@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000ac00a', 'ac_a'), ('00000000-0000-0000-0000-0000000ac00b', 'ac_b'), ('00000000-0000-0000-0000-0000000ac00d', 'ac_admin')
on conflict (id) do update set username = excluded.username;
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000ac00d');
insert into media_items (id, type, title, genres, metadata) values ('10000000-0000-0000-0000-0000000ac001', 'movie', 'AC Film', '{Drama}', '{}');
insert into reviews (id, user_id, media_id, body) values ('80000000-0000-0000-0000-0000000ac001', '00000000-0000-0000-0000-0000000ac00a', '10000000-0000-0000-0000-0000000ac001', 'kötü yorum');
insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), '00000000-0000-0000-0000-0000000ac00a', now(), now());
insert into reports (id, reporter_id, target_type, target_id, reason) values
  ('b0000000-0000-0000-0000-0000000ac001', '00000000-0000-0000-0000-0000000ac00b', 'review', '80000000-0000-0000-0000-0000000ac001', 'Taciz'),
  ('b0000000-0000-0000-0000-0000000ac002', '00000000-0000-0000-0000-0000000ac00b', 'user', '00000000-0000-0000-0000-0000000ac00a', 'Taciz'),
  ('b0000000-0000-0000-0000-0000000ac003', '00000000-0000-0000-0000-0000000ac00b', 'user', '00000000-0000-0000-0000-0000000ac00d', 'Deneme');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00b');
select is((select count(*)::int from reviews where user_id = '00000000-0000-0000-0000-0000000ac00a'), 1, 'önce yorum görünür');
select throws_ok($$select admin_sanction('b0000000-0000-0000-0000-0000000ac001', 'close')$$, 'P0001', 'Yetkisiz', 'yönetici olmayan kapatamaz');
select throws_ok($$select admin_reopen_account('00000000-0000-0000-0000-0000000ac00a')$$, 'P0001', 'Yetkisiz', 'yönetici olmayan açamaz');
select throws_ok($$select close_account('00000000-0000-0000-0000-0000000ac00a', null)$$, '42501', null, 'iç fonksiyon dışarıya kapalı');
select throws_ok($$select * from blocked_emails$$, '42501', null, 'e-posta özetleri okunamaz');

-- Dondurma
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00d');
select throws_ok($$select admin_sanction('b0000000-0000-0000-0000-0000000ac003', 'close')$$, 'P0001', 'Yöneticiye yaptırım uygulanamaz', 'yönetici kapatılamaz');
select lives_ok($$select admin_sanction('b0000000-0000-0000-0000-0000000ac001', 'freeze7')$$, 'içeriğin sahibi dondurulur');
select is((select count(*)::int from admin_reports() where id = 'b0000000-0000-0000-0000-0000000ac001'), 1, 'içerik şikâyeti kaldırılabilsin diye açık kalır');
select is((select username from admin_closed_accounts()), 'ac_a', 'yönetici listede görür');
reset role;
select ok((select banned_until between now() + interval '6 days' and now() + interval '8 days' from auth.users where id = '00000000-0000-0000-0000-0000000ac00a'), 'giriş 7 gün kapalı');
select is((select count(*)::int from auth.sessions where user_id = '00000000-0000-0000-0000-0000000ac00a'), 0, 'açık oturumlar kapanır');
select is((select count(*)::int from blocked_emails), 0, 'dondurmada e-posta engellenmez');
select is((select count(*)::int from notifications where user_id = '00000000-0000-0000-0000-0000000ac00a' and kind = 'moderation'), 1, 'nedeni bildirilir');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00b');
select is((select count(*)::int from reviews where user_id = '00000000-0000-0000-0000-0000000ac00a'), 0, 'yorumu görünmez');
select is((select count(*)::int from profiles where username = 'ac_a'), 0, 'profili görünmez');
select is((select count(*)::int from admin_closed_accounts()), 0, 'liste yalnızca yöneticiye');
select ok(not can_see_user('00000000-0000-0000-0000-0000000ac00a'), 'diğer yollardan da görünmez');
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00a');
select throws_ok($$insert into lists (user_id, title) values ('00000000-0000-0000-0000-0000000ac00a', 'x')$$, '42501', null, 'eldeki anahtarla yazamaz');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select count(*)::int from profiles where username = 'ac_a'), 0, 'oturumsuz ziyaretçiye de görünmez');
select is((select count(*)::int from profiles where username = 'ac_b'), 1, 'diğer profiller görünür');
reset role;

-- Süresi dolunca kendiliğinden
update account_closures set until = now() - interval '1 minute';
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00b');
select is((select count(*)::int from reviews where user_id = '00000000-0000-0000-0000-0000000ac00a'), 1, 'süre dolunca içerik döner');

-- Kapatma
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00d');
select lives_ok($$select admin_sanction('b0000000-0000-0000-0000-0000000ac002', 'close')$$, 'kalıcı kapatılır');
reset role;
select is((select count(*)::int from expired_closures()), 0, '30 gün dolmadan silinecekler arasında değil');
select throws_ok($$insert into auth.users (id, email) values (gen_random_uuid(), 'AC-a+yeni@test.local')$$, 'P0001', 'email_blocked', 'aynı e-postayla yeni hesap açılamaz');
select lives_ok($$insert into auth.users (id, email) values (gen_random_uuid(), 'baska@test.local')$$, 'başka e-posta etkilenmez');
select is((select count(*)::int from blocked_emails where email_hash like '%ac-a%'), 0, 'e-postanın kendisi saklanmaz');
update account_closures set created_at = now() - interval '31 days';
select is((select expired_closures()), '00000000-0000-0000-0000-0000000ac00a'::uuid, '30 gün sonra silinecekler arasında');

-- Yeniden açma
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000ac00d');
select lives_ok($$select admin_reopen_account('00000000-0000-0000-0000-0000000ac00a')$$, 'yeniden açılır');
reset role;
select is((select banned_until from auth.users where id = '00000000-0000-0000-0000-0000000ac00a'), null, 'giriş açılır');
select is((select count(*)::int from blocked_emails), 0, 'e-posta engeli kalkar');
select ok((select prosrc like '%closed_account_ids%' from pg_proc where proname = 'suggest_people'), 'kişi önerilerinde de çıkmaz');

select * from finish();
rollback;
