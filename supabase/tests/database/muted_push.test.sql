-- Bildirim ayarları (20261225230000_muted_push_kinds): ekrandaki her tür kaydedilir, bilinmeyen tür atılır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000b1d01', 'bi-a@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000b1d01', 'bi_a')
on conflict (id) do update set username = excluded.username;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000b1d01","role":"authenticated"}', true);
select lives_ok($$select set_muted_push(array['video', 'suggestion', 'repost', 'like', 'moderation', 'uydurma'])$$, 'kaydeder');
reset role;
select is((select muted_push from profiles where id = '00000000-0000-0000-0000-0000000b1d01'),
  array['like', 'repost', 'suggestion', 'video'], 'bilinenler kalır; moderasyon ve uydurma tür kapatılamaz');
set local role authenticated;
select set_muted_push('{}');
reset role;
select is((select muted_push from profiles where id = '00000000-0000-0000-0000-0000000b1d01'), '{}'::text[], 'hepsi yeniden açılır');

select * from finish();
rollback;
