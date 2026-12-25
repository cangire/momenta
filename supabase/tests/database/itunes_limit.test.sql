-- Sağlayıcı uyarıları (20261226000000_itunes_limit): 429 sınır diye bildirilir, günde bir bildirim, tekrarlar sayılır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000b1e01', 'pa-a@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000b1e01', 'pa_a')
on conflict (id) do update set username = excluded.username;
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000b1e01');

select record_provider_failure('deneme-sinir', 429);
select record_provider_failure('deneme-sinir', 429);
select record_provider_failure('deneme-ret', 403);

select is((select hits from provider_alerts where provider = 'deneme-sinir'), 2, 'tekrarlar sayılır');
select is((select count(*)::int from notifications where user_id = '00000000-0000-0000-0000-0000000b1e01'
  and kind = 'provider_alert' and title like '%deneme-sinir'), 1, 'günde bir bildirim');
select ok(exists(select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000b1e01'
  and title = 'İstek sınırına takıldı: deneme-sinir'), '429 sınır diye bildirilir');
select ok(exists(select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000b1e01'
  and title = 'Veri kaynağı erişimi reddedildi: deneme-ret'), '403 erişim reddi kalır');

select * from finish();
rollback;
