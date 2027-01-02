-- Yeniden izlerken eski yer saklanır (20270102100000_rewatch_keep_place).
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000009c001', 'rp-me@test.local');
insert into profiles (id, username) values ('00000000-0000-0000-0000-00000009c001', 'rp_me')
on conflict (id) do update set username = excluded.username;
insert into media_items (id, type, title, metadata) values
  ('10000000-0000-0000-0000-00000009d001', 'tv', 'RP Yarım', '{"season_episodes":[10,10,10,10],"runtime_minutes":60}'),
  ('10000000-0000-0000-0000-00000009d002', 'tv', 'RP Bitmiş', '{"season_episodes":[8,6],"episodes":14,"runtime_minutes":60}'),
  ('10000000-0000-0000-0000-00000009d003', 'movie', 'RP Film', '{}');
insert into user_library (user_id, media_id, status, progress_season, progress_episode, updated_at) values
  ('00000000-0000-0000-0000-00000009c001', '10000000-0000-0000-0000-00000009d001', 'in_progress', 4, 3, '2026-01-01'),
  ('00000000-0000-0000-0000-00000009c001', '10000000-0000-0000-0000-00000009d002', 'completed', null, null, '2026-01-01'),
  ('00000000-0000-0000-0000-00000009c001', '10000000-0000-0000-0000-00000009d003', 'completed', null, null, '2026-01-01');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000009c001","role":"authenticated"}', true);
create temp view r as select m.title, l.status::text as status, l.progress_season::int as s, l.progress_episode::int as e,
  l.kept_season::int as ks, l.kept_episode::int as ke, l.updated_at
  from user_library l join media_items m on m.id = l.media_id where l.user_id = auth.uid();
create temp view hours as select my_stats()->'minutes'->>'tv' as m;

select is((select m from hours), '2820', 'başta: 33 + 14 bölüm');
select restart_at('10000000-0000-0000-0000-00000009d001', 1, 0);
select results_eq($$select status, s, e, ks, ke from r where title = 'RP Yarım'$$, $$values ('in_progress', 1, 0, 4, 3)$$,
  'başa dönünce eski yer saklanır');
select is((select m from hours), '2820', 'izlenen saatler düşmez');
select is((select updated_at from r where title = 'RP Yarım'), '2026-01-01'::timestamptz, 'akışa yeni hareket düşmez');
select results_eq($$select viewer_season, viewer_episode from episode_page('10000000-0000-0000-0000-00000009d001', 2, 1)$$,
  $$values (4, 3)$$, 'bölüm sohbetinde eski yer geçerli');

update user_library set progress_season = 2, progress_episode = 5 where media_id = '10000000-0000-0000-0000-00000009d001' and user_id = auth.uid();
select restart_at('10000000-0000-0000-0000-00000009d001', 1, 2);
select results_eq($$select s, e, ks, ke from r where title = 'RP Yarım'$$, $$values (1, 2, 4, 3)$$,
  'arada yine başa dönülürse en ileri yer kalır');
select throws_ok($$select restart_at('10000000-0000-0000-0000-00000009d001', 3, 1)$$, 'P0001', null, 'ileri gidiş buradan geçmez');
update user_library set progress_season = 4, progress_episode = 3 where media_id = '10000000-0000-0000-0000-00000009d001' and user_id = auth.uid();
select results_eq($$select s, e, ks, ke from r where title = 'RP Yarım'$$, $$values (4, 3, null::int, null::int)$$,
  'eski yere gelince silinir');

-- Yerini düzelten (soruda "Hayır"): düz güncelleme, saat düşer.
update user_library set progress_season = 3, progress_episode = 0 where media_id = '10000000-0000-0000-0000-00000009d001' and user_id = auth.uid();
select is((select ks from r where title = 'RP Yarım'), null, 'düzeltmede yer saklanmaz');

select throws_ok($$select restart_at('10000000-0000-0000-0000-00000009d002', 1, 0)$$, 'P0001', null, 'bitmiş kayıt start_again''den geçer');
select start_again('10000000-0000-0000-0000-00000009d002', 1, 1);
select results_eq($$select status, s, e, ks, ke from r where title = 'RP Bitmiş'$$, $$values ('in_progress', 1, 1, 2, 6)$$,
  'bitmişte bölüm işaretlenmemişse dizinin sonu saklanır');
select is((select m from hours), '2040', 'bitmişe yeniden başlayınca da saatler kalır: 20 + 14 bölüm');
select undo_start_again('10000000-0000-0000-0000-00000009d002', 2, 6);
select results_eq($$select status, ks from r where title = 'RP Bitmiş'$$, $$values ('completed', null::int)$$, 'geri alınca yer silinir');
select lives_ok($$select start_again('10000000-0000-0000-0000-00000009d003', 1, 1)$$, 'sezonu olmayanda da çalışır');
select is((select ks from r where title = 'RP Film'), null, 'sezonu olmayanda saklanacak yer yok');

select * from finish();
rollback;
