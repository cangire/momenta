-- Gizlilik kuralları (gizli hesap, takip isteği, takip listeleri, kilitli gönderi). Yalnızca yerel `supabase test db`
-- (README.md). A gizli hesap, B onun takipçisi, C yabancı.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'pa@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', 'pb@test.local'),
  ('00000000-0000-0000-0000-0000000000c1', 'pc@test.local');
insert into profiles (id, username, is_private) values
  ('00000000-0000-0000-0000-0000000000a1', 'priv_a', true),
  ('00000000-0000-0000-0000-0000000000b1', 'priv_b', false),
  ('00000000-0000-0000-0000-0000000000c1', 'priv_c', false)
on conflict (id) do update set is_private = excluded.is_private;
insert into follows (follower_id, following_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');
insert into posts (id, user_id, body) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'A gönderisi');
insert into posts (id, user_id, body, followers_only) values
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000b1', 'B kilitli', true);

-- A'nın (gizli) başkalarının paylaşımlarında bıraktığı izler ve B'nin A'nın yorumuna cevabı.
insert into media_items (id, type, title) values ('00000000-0000-0000-0000-0000000000e1', 'movie', 'PV Film');
insert into reviews (id, user_id, media_id, body) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000e1', 'B yorumu'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 'A yorumu');
insert into creations (id, user_id, kind, title, description, link_url) values
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000b1', 'article', 'B eseri',
   'Açıklama en az on karakter', 'https://example.com/pv');
insert into review_likes (review_id, user_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1');
insert into creation_likes (creation_id, user_id) values
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000a1');
insert into reposts (target_type, target_id, user_id) values
  ('creation', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000a1');
insert into review_replies (review_id, user_id, body) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'A cevabı'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b1', 'B cevabı');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- C (yabancı) ---------------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from posts where user_id = '00000000-0000-0000-0000-0000000000a1'), 0,
  'yabancı gizli hesabın gönderisini görmez');
select is((select count(*)::int from follows where following_id = '00000000-0000-0000-0000-0000000000a1'), 0,
  'yabancı gizli hesabın takipçi listesini görmez');
select is((select followers::int from follow_counts('00000000-0000-0000-0000-0000000000a1')), 1,
  'takipçi sayısı herkese açık');
select is((select count(*)::int from posts where id = '00000000-0000-0000-0000-0000000000f2'), 0,
  'yabancı kilitli gönderiyi görmez');
select throws_ok(
  $$ insert into follows (follower_id, following_id)
     values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'gizli hesaba doğrudan takip yok');
select is(follow_user('00000000-0000-0000-0000-0000000000a1'), 'requested', 'gizli hesaba istek gider');
select is(can_comment_on('00000000-0000-0000-0000-0000000000a1'), false, 'yabancı gizli hesaba yorum yazamaz');
select is((select count(*)::int from feed_stats(
  '[{"k":"p","t":"post","id":"00000000-0000-0000-0000-0000000000f1"}]'::jsonb)), 0,
  'kart sayaçları gizli hesabın gönderisi için dönmez');

select is((select count(*)::int from review_likes), 0, 'yabancı gizli hesabın yorum beğenisini görmez');
select is((select count(*)::int from creation_likes), 0, 'yabancı gizli hesabın eser beğenisini görmez');
select is((select count(*)::int from reposts), 0, 'yabancı gizli hesabın yeniden gönderisini görmez');
select is((select count(*)::int from review_replies), 0,
  'yabancı gizli hesabın cevabını da, gizli hesabın yorumuna yazılan cevabı da görmez');
select is((select likes::int from review_stats('00000000-0000-0000-0000-0000000000e1')
  where review_id = '00000000-0000-0000-0000-0000000000d1'), 1, 'yorumun beğeni sayısı eksilmez');
select is((select like_count from creation_summaries(p_creation => '00000000-0000-0000-0000-0000000000d3')), 1,
  'eserin beğeni sayısı eksilmez');
select lives_ok($$ select * from meme_summaries() $$, 'anlık listesi çalışır');

-- B (takipçi) ---------------------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from posts where user_id = '00000000-0000-0000-0000-0000000000a1'), 1,
  'takipçi gizli hesabın gönderisini görür');
select throws_ok(
  $$ select set_repost('post', '00000000-0000-0000-0000-0000000000f1', null, null, true) $$,
  null, null, 'gizli hesabın gönderisi yeniden gönderilemez');

select is((select count(*)::int from review_likes) + (select count(*)::int from creation_likes)
  + (select count(*)::int from reposts), 3, 'takipçi gizli hesabın beğeni ve yeniden gönderilerini görür');
select is((select count(*)::int from review_replies), 2, 'takipçi cevapları görür');

-- A (sahip) -----------------------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from my_follow_requests()), 1, 'gelen istek listede');
select lives_ok($$ select respond_follow_request('00000000-0000-0000-0000-0000000000c1', true) $$, 'istek onaylanır');

-- C artık takipçi -----------------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from posts where user_id = '00000000-0000-0000-0000-0000000000a1'), 1,
  'onaydan sonra gönderiyi görür');
select is(can_comment_on('00000000-0000-0000-0000-0000000000a1'), true, 'onaydan sonra yorum yazabilir');

reset role;
select * from finish();
rollback;
