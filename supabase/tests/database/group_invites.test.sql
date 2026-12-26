-- Gruba bağlantıyla davet (20261227130000_group_invites): kod yalnızca üyeye, önizleme ad ve sayıyla sınırlı, engelli,
-- süresi dolmuş, yenilenmiş ve çıkarılmış durumlarda katılınamaz.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email)
  select ('21000000-0000-0000-0000-00000000000' || x)::uuid, 'gi' || x || '@test.local' from unnest(array['a','b','c','d','e']) x;
insert into profiles (id, username)
  select ('21000000-0000-0000-0000-00000000000' || x)::uuid, 'gi_' || x from unnest(array['a','b','c','d','e']) x
on conflict (id) do nothing;
insert into chat_groups (id, name, created_by) values
  ('21000000-0000-0000-0000-0000000000a1', 'Cuma gecesi', '21000000-0000-0000-0000-00000000000a');
insert into chat_group_members (group_id, user_id, role) values
  ('21000000-0000-0000-0000-0000000000a1', '21000000-0000-0000-0000-00000000000a', 'owner'),
  ('21000000-0000-0000-0000-0000000000a1', '21000000-0000-0000-0000-00000000000b', 'member');
-- D, kurucuyu engelledi.
insert into blocks (blocker_id, blocked_id) values
  ('21000000-0000-0000-0000-00000000000d', '21000000-0000-0000-0000-00000000000a');

create temp table k (n text primary key, code text);
grant all on k to authenticated, anon;
create function pg_temp.as_user(p text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '21000000-0000-0000-0000-00000000000' || p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.code() returns text language sql as $$ select code from k where n = 'now' $$;

select ok(not has_function_privilege('anon', 'group_invite_code(uuid, boolean)', 'execute'), 'oturumsuz kod alamaz');
select ok(not has_function_privilege('anon', 'join_chat_group(text)', 'execute'), 'oturumsuz katılamaz');

set local role authenticated;
select pg_temp.as_user('c');
select throws_ok($$select group_invite_code('21000000-0000-0000-0000-0000000000a1')$$, 'not_member', 'üye olmayan kod alamaz');
select throws_ok('select * from group_invites', '42501', null, 'tablo doğrudan okunamaz');

select pg_temp.as_user('b');
insert into k values ('now', group_invite_code('21000000-0000-0000-0000-0000000000a1'));
select ok(pg_temp.code() ~ '^[0-9a-f]{16}$', 'üye kod alır');
select throws_ok($$select group_invite_code('21000000-0000-0000-0000-0000000000a1', true)$$, 'not_group_owner', 'üye yenileyemez');
select pg_temp.as_user('a');
select is(group_invite_code('21000000-0000-0000-0000-0000000000a1'), pg_temp.code(), 'grubun tek geçerli bağlantısı var');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(share_preview('group', pg_temp.code()), '{"kind":"group","name":"Cuma gecesi","count":2}'::jsonb,
  'oturumsuz önizleme yalnızca ad ve sayı');
select ok(share_preview('group', 'yok') is null, 'geçersiz kodda önizleme yok');

set local role authenticated;
select pg_temp.as_user('d');
select throws_ok('select join_chat_group(pg_temp.code())', 'invite_invalid', 'kurucuyla engeli olan katılamaz');
select pg_temp.as_user('c');
select throws_ok($$select join_chat_group('yok')$$, 'invite_invalid', 'geçersiz kod');
select is(join_chat_group(pg_temp.code()), '21000000-0000-0000-0000-0000000000a1'::uuid, 'kodla katılır');
select is(join_chat_group(pg_temp.code()), '21000000-0000-0000-0000-0000000000a1'::uuid, 'ikinci dokunuş da gruba götürür');
select is((select role from chat_group_members where user_id = auth.uid()), 'member', 'üye olarak girer');
-- Çıkıp yeniden girince bildirim tekrarlanmaz.
delete from chat_group_members where user_id = auth.uid();
select lives_ok('select join_chat_group(pg_temp.code())', 'kendi ayrılan bağlantıyla geri girebilir');
reset role;
select is((select count(*)::int from notifications where user_id = '21000000-0000-0000-0000-00000000000b'
  and actor_id = '21000000-0000-0000-0000-00000000000c'), 1, 'daveti paylaşana bir kez haber verilir');

-- Kurucu C'yi çıkarır: bağlantı kapanır.
set local role authenticated;
select pg_temp.as_user('a');
delete from chat_group_members where user_id = '21000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('c');
select throws_ok('select join_chat_group(pg_temp.code())', 'invite_invalid', 'çıkarılan eski bağlantıyla giremez');

select pg_temp.as_user('a');
insert into k values ('old', group_invite_code('21000000-0000-0000-0000-0000000000a1'));
update k set code = group_invite_code('21000000-0000-0000-0000-0000000000a1', true) where n = 'now';
select pg_temp.as_user('e');
select throws_ok($$select join_chat_group((select code from k where n = 'old'))$$, 'invite_invalid', 'yenilenince eski kod kapanır');
reset role;
update group_invites set expires_at = now() - interval '1 minute';
set local role authenticated;
select throws_ok('select join_chat_group(pg_temp.code())', 'invite_invalid', 'süresi dolan kod geçmez');
select pg_temp.as_user('b');
select isnt(group_invite_code('21000000-0000-0000-0000-0000000000a1'), pg_temp.code(), 'süresi dolunca yeni kod üretilir');
reset role;

insert into auth.users (id, email) select ('22000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'gf' || i || '@test.local' from generate_series(1, 48) i;
insert into profiles (id, username) select ('22000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'gf_' || i from generate_series(1, 48) i on conflict (id) do nothing;
insert into chat_group_members (group_id, user_id) select '21000000-0000-0000-0000-0000000000a1', ('22000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 48) i;
set local role authenticated;
select pg_temp.as_user('b');
update k set code = group_invite_code('21000000-0000-0000-0000-0000000000a1') where n = 'now';
select pg_temp.as_user('e');
select throws_ok('select join_chat_group(pg_temp.code())', 'group_full', '50 kişilik grup dolu');
reset role;

select * from finish();
rollback;
