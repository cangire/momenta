-- Hareketli anlık (kesit / kendi videon) yalnızca Üretici üyelikte; fotoğraf / GIF anlığı herkese açık.
-- A: üretici. B: üye değil. Kurulum süper kullanıcıyla, sınamalar `authenticated` rolüyle.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('30000000-0000-0000-0000-00000000000a', 'ma@test.local'),
  ('30000000-0000-0000-0000-00000000000b', 'mb@test.local');
insert into profiles (id, username) values
  ('30000000-0000-0000-0000-00000000000a', 'motion_a'),
  ('30000000-0000-0000-0000-00000000000b', 'motion_b')
on conflict (id) do nothing;
insert into memberships (user_id, creator_until) values
  ('30000000-0000-0000-0000-00000000000a', now() + interval '30 days');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
-- Yapay zekâ denetimi isteği (pg_net) testte gönderilmesin.
select set_config('momenta.restoring', '1', true);
set local role authenticated;

select pg_temp.as_user('30000000-0000-0000-0000-00000000000b');
select lives_ok(
  $$ insert into memes (image_url) values ('https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000b/a.jpg') $$,
  'üye olmayan fotoğraf / GIF anlığı paylaşır');
select throws_ok(
  $$ insert into memes (image_url, clip_youtube_id, clip_start, clip_end)
     values ('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg', 'abcdefghijk', 1, 5) $$,
  '42501', null, 'üye olmayan kesit paylaşamaz');
select throws_ok(
  $$ insert into memes (image_url, video_url, audio_url)
     values ('https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000b/a.jpg', 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000b/v.mp4', 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000b/s.m4a') $$,
  '42501', null, 'üye olmayan kendi videosundan anlık paylaşamaz');

select pg_temp.as_user('30000000-0000-0000-0000-00000000000a');
select lives_ok(
  $$ insert into memes (image_url, video_url, audio_url)
     values ('https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000a/a.jpg', 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000a/v.mp4', 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000a/s.m4a') $$,
  'üretici kendi videosundan anlık paylaşır');

-- KLIPY GIF'i yalnızca olduğu gibi (20261223100000_klipy_plain_gifs).
select lives_ok(
  $$ insert into memes (image_url, scene, top_text) values ('https://static.klipy.com/ii/a/1.gif', 'klipy:a', 'Yorum') $$,
  'KLIPY GIF''i yorumla paylaşılır');
select throws_like(
  $$ insert into memes (image_url, scene, overlays) values ('https://static.klipy.com/ii/a/1.gif', 'klipy:a', '[{"kind":"text","text":"x"}]') $$,
  '%olduğu gibi%', 'KLIPY GIF''inin üstüne katman konmaz');
select throws_like(
  $$ insert into memes (image_url, scene, audio_url)
     values ('https://static.klipy.com/ii/a/1.gif', 'klipy:a', 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/30000000-0000-0000-0000-00000000000a/s.m4a') $$,
  '%olduğu gibi%', 'KLIPY GIF''ine ses eklenmez');

select * from finish();
rollback;
