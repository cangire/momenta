-- Apple yenileme anahtarı: kullanıcı yalnızca kendi anahtarını yazar, okuyamaz; hesap silinince silinir
-- (20261220060000_apple_tokens).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000a9901', 'apple@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a9901","role":"authenticated"}', true);
select save_apple_token('r.apple-refresh-token-1');
select save_apple_token('r.apple-refresh-token-2');
select save_apple_token('kısa');
select throws_ok('select refresh_token from apple_tokens', '42501', null, 'istemci anahtarı okuyamaz');
reset role;

select is((select refresh_token from apple_tokens where user_id = '00000000-0000-0000-0000-0000000a9901'),
          'r.apple-refresh-token-2', 'son anahtar saklanır, geçersiz değer yazılmaz');
select is((select count(*)::int from apple_tokens), 1, 'kullanıcı başına tek satır');

set local role anon;
select throws_ok($$select save_apple_token('r.apple-refresh-token-3')$$, '42501', null, 'oturumsuz çağrılamaz');
reset role;

delete from auth.users where id = '00000000-0000-0000-0000-0000000a9901';
select is((select count(*)::int from apple_tokens), 0, 'hesap silinince anahtar da silinir');

select * from finish();
rollback;
