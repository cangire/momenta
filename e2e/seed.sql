-- Uçtan uca testin örnek verileri. Yalnızca yerel / CI'daki geçici Supabase'e yüklenir. Kişiler ve yapımlar uydurma.
begin;
set local client_min_messages = error;
-- Yeniden çalıştırınca aynı yerden başlasın.
truncate auth.users, media_items cascade;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', name || '@ornek.test',
  extensions.crypt('ornek-sifre-2026', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
  '{}', now(), now(), '', '', '', ''
from (values ('00000000-0000-4000-8000-0000000000a1', 'deniz'), ('00000000-0000-4000-8000-0000000000a2', 'elif'),
  ('00000000-0000-4000-8000-0000000000a3', 'mert')) u(id, name);
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id, id, json_build_object('sub', id, 'email', email), 'email', now(), now(), now() from auth.users;
insert into profiles (id, username, display_name)
select id, split_part(email, '@', 1), initcap(split_part(email, '@', 1)) from auth.users
on conflict (id) do update set username = excluded.username, display_name = excluded.display_name;
insert into age_checks (user_id, band, source) select id, '13+', 'self' from auth.users on conflict do nothing;
insert into follows select a.id, b.id from profiles a, profiles b where a.id <> b.id on conflict do nothing;

insert into media_items (id, type, title, year, genres, metadata) values
  ('10000000-0000-4000-8000-000000000001', 'movie', 'Gece Vapuru', 2026, '{Dram}', '{"runtime_minutes":112}'),
  ('10000000-0000-4000-8000-000000000002', 'tv', 'Tuzlu Rüzgâr', 2025, '{Dram}', '{"season_episodes":[8,8],"seasons":2,"episodes":16}'),
  ('10000000-0000-4000-8000-000000000003', 'book', 'Kızıl Dosya', 1887, '{Polisiye}', '{}'),
  ('10000000-0000-4000-8000-000000000004', 'game', 'Minik Orman', 2025, '{Simülasyon}', '{}');
-- Ayrıntılar yeni alınmış sayılsın: sayfa, testte olmayan sunucu fonksiyonunu beklemesin.
update media_items set metadata = metadata || jsonb_build_object('detail_fetched_at', now(), 'detail_version', 16);
insert into user_library (user_id, media_id, status, rating, source, finished_on) values
  ('00000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-000000000001', 'planned', null, 'manual', null),
  ('00000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-000000000003', 'completed', 9, 'manual', current_date);
insert into reviews (id, user_id, media_id, body) values
  ('60000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-000000000001', 'Elif bu filmi çok sevdi.');
insert into lists (id, user_id, title, is_public) values
  ('80000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a1', 'Yaz listem', true),
  ('80000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000a1', 'Gizli liste', false);
insert into list_items (list_id, media_id) values ('80000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001');
insert into posts (id, user_id, body) values
  ('70000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a2', 'Hafta sonu ne izliyoruz?');

insert into chat_groups (id, name, created_by) values
  ('90000000-0000-4000-8000-000000000001', 'Film Gecesi', '00000000-0000-4000-8000-0000000000a1');
insert into chat_group_members (group_id, user_id, role, last_read_at)
select '90000000-0000-4000-8000-000000000001', id, case username when 'deniz' then 'owner' else 'member' end, now() from profiles
on conflict do nothing;
insert into chat_group_messages (group_id, sender_id, body) values
  ('90000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a2', 'Cuma bende toplanıyoruz');
insert into group_invites (group_id, code, created_by) values
  ('90000000-0000-4000-8000-000000000001', 'ornekdavet', '00000000-0000-4000-8000-0000000000a1');
select create_poll('00000000-0000-4000-8000-0000000000a2', 'Hangisini izleyelim?', array['10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002']::uuid[], 24, '90000000-0000-4000-8000-000000000001', false) is not null as anket;
insert into memes (id, user_id, media_id, image_url, top_text) values ('40000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-000000000001', 'https://image.tmdb.org/t/p/w780/ornek.jpg', 'Bir bölüm daha');
insert into creations (id, user_id, kind, title, description) values ('30000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-0000000000a2', 'article', 'Kıyı Yazıları', 'Deniz kıyısında geçen kısa bir yazı.');
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000a3');
-- Oturumsuz ziyaretçi testleri boş tabloya bakıp yanlışlıkla geçmesin.
insert into notifications (user_id, kind, title, body) values ('00000000-0000-4000-8000-0000000000a1', 'system', 'Örnek', 'Örnek');
insert into blocks values ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a2');
insert into reports (reporter_id, target_type, target_id, reason) values
  ('00000000-0000-4000-8000-0000000000a3', 'user', '00000000-0000-4000-8000-0000000000a2', 'örnek');
insert into push_tokens (token, user_id) values ('ornek-push', '00000000-0000-4000-8000-0000000000a1');
insert into voip_tokens (token, user_id) values (repeat('0', 64), '00000000-0000-4000-8000-0000000000a1');
insert into concerts (user_id, artist, day) values ('00000000-0000-4000-8000-0000000000a1', 'Örnek Grup', current_date + 30);
insert into recommendations (id, from_user, to_user, media_id) values ('50000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-000000000004');
insert into recommendation_messages (recommendation_id, sender_id, body) values
  ('50000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a2', 'Bunu oynamalısın');
commit;
