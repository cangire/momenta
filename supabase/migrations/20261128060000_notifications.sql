-- Bildirimler: olaylar 'notifications' tablosuna yazılır (uygulama içi bildirim listesi de buradan okunur),
-- ardından pg_net ile send-push Edge Function'ı dürtülür. Fonksiyon gövdeye güvenmez; yalnızca tablodaki
-- gönderilmemiş kayıtları işler — bu yüzden çağrı için gizli anahtar gerekmez.

create extension if not exists pg_net with schema extensions;

create table push_tokens (
  token text primary key,
  user_id uuid not null references profiles on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
create index on push_tokens (user_id);
alter table push_tokens enable row level security;
create policy "kendi cihazlarını gör" on push_tokens for select using (auth.uid() = user_id);
create policy "cihaz kaydet" on push_tokens for insert with check (auth.uid() = user_id);
create policy "cihaz güncelle" on push_tokens for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "cihaz sil" on push_tokens for delete using (auth.uid() = user_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  actor_id uuid references profiles on delete cascade,
  kind text not null, -- follow | recommendation | message | reply | like
  title text not null,
  body text not null,
  url text, -- uygulama içi rota (/user/..., /recommendation/..., /media/...)
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz
);
create index on notifications (user_id, created_at desc);
create index notifications_unsent on notifications (created_at) where sent_at is null;
alter table notifications enable row level security;
create policy "kendi bildirimlerini gör" on notifications for select using (auth.uid() = user_id);
create policy "okundu yap" on notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke update on notifications from authenticated, anon;
grant update (read_at) on notifications to authenticated;

-- Bildirim oluştur + gönderimi dürt. Kendine ve engelli ilişkide bildirim yok.
create or replace function notify(p_user uuid, p_actor uuid, p_kind text, p_title text, p_body text, p_url text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_user is null or p_user = p_actor or is_blocked_between(p_user, p_actor) then
    return;
  end if;
  insert into notifications (user_id, actor_id, kind, title, body, url)
  values (p_user, p_actor, p_kind, p_title, left(p_body, 180), p_url);
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end;
$$;
revoke all on function notify(uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function display_name_of(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(display_name, username) from profiles where id = p_user;
$$;

-- Yeni takipçi
create or replace function on_follow_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify(new.following_id, new.follower_id, 'follow', 'Yeni takipçi',
    display_name_of(new.follower_id) || ' seni takip etmeye başladı',
    '/user/' || (select username from profiles where id = new.follower_id));
  return new;
end; $$;
create trigger follows_notify after insert on follows for each row execute function on_follow_notify();

-- Yeni öneri
create or replace function on_recommendation_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify(new.to_user, new.from_user, 'recommendation',
    display_name_of(new.from_user) || ' sana bir öneri gönderdi',
    (select title from media_items where id = new.media_id) || coalesce(' — “' || new.note || '”', ''),
    '/recommendation/' || new.id);
  return new;
end; $$;
create trigger recommendations_notify after insert on recommendations for each row execute function on_recommendation_notify();

-- Sohbette yeni mesaj (karşı tarafa)
create or replace function on_message_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare r recommendations;
begin
  select * into r from recommendations where id = new.recommendation_id;
  perform notify(case when new.sender_id = r.from_user then r.to_user else r.from_user end, new.sender_id, 'message',
    display_name_of(new.sender_id), new.body, '/recommendation/' || r.id);
  return new;
end; $$;
create trigger recommendation_messages_notify after insert on recommendation_messages for each row execute function on_message_notify();

-- Yorumuna cevap
create or replace function on_reply_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare rv reviews;
begin
  select * into rv from reviews where id = new.review_id;
  perform notify(rv.user_id, new.user_id, 'reply',
    display_name_of(new.user_id) || ' yorumuna cevap verdi', new.body, '/media/' || rv.media_id);
  return new;
end; $$;
create trigger review_replies_notify after insert on review_replies for each row execute function on_reply_notify();

-- Yorumun beğenildi
create or replace function on_like_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare rv reviews;
begin
  select * into rv from reviews where id = new.review_id;
  perform notify(rv.user_id, new.user_id, 'like',
    display_name_of(new.user_id) || ' yorumunu beğendi',
    (select title from media_items where id = rv.media_id), '/media/' || rv.media_id);
  return new;
end; $$;
create trigger review_likes_notify after insert on review_likes for each row execute function on_like_notify();
