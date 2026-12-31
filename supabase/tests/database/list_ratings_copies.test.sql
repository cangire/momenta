-- Liste puanı ve kopyası (20261226240000): puan yalnızca verene görünür, kopya gizli ve notsuz açılır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000ca00a', 'lc-a@test.local'), ('00000000-0000-0000-0000-0000000ca00b', 'lc-b@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-0000000ca00a', 'lc_a'), ('00000000-0000-0000-0000-0000000ca00b', 'lc_b')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, genres, metadata) values ('10000000-0000-0000-0000-0000000ca001', 'music', 'LC Şarkı', '{}', '{}');
insert into lists (id, user_id, title, is_public) values
  ('80000000-0000-0000-0000-0000000ca001', '00000000-0000-0000-0000-0000000ca00a', 'Yaz', true),
  ('80000000-0000-0000-0000-0000000ca002', '00000000-0000-0000-0000-0000000ca00a', 'Gizli', false);
insert into list_items (list_id, media_id, note) values ('80000000-0000-0000-0000-0000000ca001', '10000000-0000-0000-0000-0000000ca001', 'özel not');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000ca00b');
select lives_ok($$select rate_list('80000000-0000-0000-0000-0000000ca001', 9)$$, 'liste puanlanır');
select throws_ok($$select rate_list('80000000-0000-0000-0000-0000000ca002', 9)$$, 'P0001', 'list_not_found', 'göremediği puanlanmaz');
select throws_ok($$select copy_list('80000000-0000-0000-0000-0000000ca002')$$, 'P0001', 'list_not_found', 'göremediği aktarılmaz');
select lives_ok($$select copy_list('80000000-0000-0000-0000-0000000ca001')$$, 'kendine aktarır');
select is((select row(l.title, l.is_public, i.note)::text from lists l join list_items i on i.list_id = l.id
  where l.copied_from = '80000000-0000-0000-0000-0000000ca001'), '(Yaz,f,)', 'kopya gizli ve notsuz');
select is((select row(my_rating, rating_count)::text from list_extras('80000000-0000-0000-0000-0000000ca001')), '(9,0)', 'az puanda ortalama yok');
select is((select string_agg(title, ',') from my_liked_lists(extract(year from now() at time zone 'Europe/Istanbul')::int)), 'Yaz', 'yılın listesi');

select pg_temp.as_user('00000000-0000-0000-0000-0000000ca00a');
select is((select count(*)::int from list_ratings), 0, 'liste sahibi kimin puan verdiğini görmez');

select * from finish();
rollback;
