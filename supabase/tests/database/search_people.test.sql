-- Kişi arama (20270102110000_search_people): Türkçe harf, "@", kelime sırası, sıralama, engel, takip durumu, yetki.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create temp table u (n int, username text, name text);
insert into u values (1, 'zqx_me', 'Zqxben'), (2, 'zqx_cagri', 'Çağrı Işık'), (3, 'zqx_irem', 'İREM ZqxYıldız'),
  (4, 'zqxdeniz', 'Başka Ad'), (5, 'aaa_zqxdeniz', null), (6, 'zqxdeniz_2', 'Zqx İki'), (7, 'bbb_zqxdeniz', null),
  (8, 'ccc_zqxdeniz', null), (9, 'zqx_engel1', 'Zqxengel'), (10, 'zqx_engel2', 'Zqxengel');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000be' || lpad(n::text, 3, '0'))::uuid, username || '@test.local' from u;
insert into profiles (id, username, display_name, is_private)
select ('00000000-0000-0000-0000-0000000be' || lpad(n::text, 3, '0'))::uuid, username, name, n = 3 from u
on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, is_private = excluded.is_private;
-- Ben 8'i takip ediyorum, 8 de 7'yi. 3'e istek gönderdim. 9'u ben, 10 beni engelledi.
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-0000000be001', '00000000-0000-0000-0000-0000000be008'),
  ('00000000-0000-0000-0000-0000000be008', '00000000-0000-0000-0000-0000000be007');
insert into follow_requests (requester_id, target_id) values
  ('00000000-0000-0000-0000-0000000be001', '00000000-0000-0000-0000-0000000be003');
insert into blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-0000000be001', '00000000-0000-0000-0000-0000000be009'),
  ('00000000-0000-0000-0000-0000000be010', '00000000-0000-0000-0000-0000000be001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000be001","role":"authenticated"}', true);
create function pg_temp.ara(q text) returns text[] language sql as
  $$select coalesce(array_agg(username order by ord), '{}') from search_people(q) with ordinality as s(id, username, display_name, avatar_url, is_private, follow_state, ord)$$;

select is(pg_temp.ara('cagri isik'), '{zqx_cagri}', 'Türkçe harfsiz yazınca bulur');
select is(pg_temp.ara('ÇAĞRI IŞIK'), '{zqx_cagri}', 'büyük harfle bulur');
select is(pg_temp.ara('işik çagri'), '{zqx_cagri}', 'kelime sırası fark etmez');
select is(pg_temp.ara('irem zqx'), '{zqx_irem}', 'küçük i, İ ile eşleşir');
select is(pg_temp.ara(normalize('İrem Zqxyıldız', NFD)), '{zqx_irem}', 'ayrık yazılmış aksan da eşleşir');
select is(pg_temp.ara('  @zqx_irem '), '{zqx_irem}', '"@" ve boşluk fark etmez');
select is(pg_temp.ara('zqx_deniz'), '{}', 'alt çizgi joker değildir');
select is(pg_temp.ara('zqx deniz_2'), '{zqxdeniz_2}', 'boşlukla yazılan kullanıcı adı bulunur');
select is(pg_temp.ara('zqxdeniz'), '{zqxdeniz,zqxdeniz_2,ccc_zqxdeniz,bbb_zqxdeniz,aaa_zqxdeniz}',
  'sıra: tam, öyle başlayan, takip ettiğim, takip ettiğimin takip ettiği, diğerleri');
select is(pg_temp.ara('zqxengel'), '{zqx_engel1}', 'beni engelleyen çıkmaz, benim engellediğim çıkar');
select is(pg_temp.ara('zqx_me'), '{}', 'kendim çıkmam');
select is(pg_temp.ara('@z'), '{}', 'tek harfte arama yok');
select is(pg_temp.ara('zq%iz'), '{}', 'yüzde işareti joker değildir');
select results_eq($$select username, is_private, follow_state from search_people('zqx') where follow_state <> 'none' order by 1$$,
  $$values ('ccc_zqxdeniz', false, 'following'), ('zqx_engel1', false, 'blocked'), ('zqx_irem', true, 'requested')$$, 'takip durumu gelir');
select is((select count(*) from search_people('zqx', 2)), 2::bigint, 'sınır uygulanır');
reset role;
set local role anon;
select throws_ok($$select * from search_people('zqx')$$, '42501', null, 'oturumsuz aranamaz');
select * from finish();
rollback;
