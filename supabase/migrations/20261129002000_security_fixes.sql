-- Güvenlik denetimi düzeltmeleri.

-- 1) Bağlı hesaplar yalnızca sunucu tarafından yazılır (Steam OpenID / Xbox anahtar doğrulamasından sonra).
--    Önceden uygulama kendi satırına başkasının Steam kimliğini yazabiliyordu.
drop policy if exists "kendi bağlı hesapların" on linked_accounts;
create policy "kendi hesaplarını gör" on linked_accounts for select using (auth.uid() = user_id);
create policy "bağlantıyı kaldır" on linked_accounts for delete using (auth.uid() = user_id);
revoke insert, update on linked_accounts from authenticated, anon;

-- 2) Yardımcı fonksiyonlar başkaları adına sorgulanamasın (engelleme / grup üyeliği bilgisi sızmasın).
--    RLS politikaları bunları hep auth.uid() ile çağırır; oturumsuz (sunucu) bağlamda auth.uid() null'dır.
create or replace function is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is not null and auth.uid() not in (a, b) then false
    else exists (select 1 from blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
  end;
$$;
create or replace function is_group_member(p_group uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is not null and auth.uid() <> p_user then false
    else exists (select 1 from chat_group_members where group_id = p_group and user_id = p_user)
  end;
$$;
revoke execute on function is_blocked_between(uuid, uuid), is_group_member(uuid, uuid),
  is_mutual_follow(uuid, uuid), display_name_of(uuid), person_follower_count(text) from public, anon;
grant execute on function is_blocked_between(uuid, uuid), is_group_member(uuid, uuid),
  is_mutual_follow(uuid, uuid), display_name_of(uuid), person_follower_count(text) to authenticated;

-- 3) Gece işleri ve send-push için paylaşılan gizli anahtar: veritabanında üretilir (git'e girmez),
--    vault'ta saklanır. pg_cron / tetikleyiciler başlığa koyar; fonksiyonlar internal_secret_ok() ile doğrular.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'internal_secret')
where not exists (select 1 from vault.secrets where name = 'internal_secret');

create or replace function internal_headers() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret',
    (select decrypted_secret from vault.decrypted_secrets where name = 'internal_secret'));
$$;
create or replace function internal_secret_ok(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select p is not null and p = (select decrypted_secret from vault.decrypted_secrets where name = 'internal_secret');
$$;
revoke all on function internal_headers(), internal_secret_ok(text) from public, anon, authenticated;
grant execute on function internal_headers(), internal_secret_ok(text) to service_role;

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
    headers := internal_headers()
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

create or replace function on_message_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  r recommendations;
  target uuid;
  link text;
  existing uuid;
  n integer;
begin
  select * into r from recommendations where id = new.recommendation_id;
  target := case when new.sender_id = r.from_user then r.to_user else r.from_user end;
  link := '/recommendation/' || r.id;

  if target is null or target = new.sender_id or is_blocked_between(target, new.sender_id) then
    return new;
  end if;

  select id, count into existing, n from notifications
  where user_id = target and kind = 'message' and url = link and read_at is null
  order by created_at desc limit 1;

  if existing is null then
    perform notify(target, new.sender_id, 'message', display_name_of(new.sender_id), new.body, link);
  else
    update notifications set
      count = n + 1,
      actor_id = new.sender_id,
      title = display_name_of(new.sender_id) || ' · ' || (n + 1) || ' yeni mesaj',
      body = left(new.body, 180),
      created_at = now(),
      sent_at = null
    where id = existing;
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return new;
end; $$;

create or replace function on_group_message_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  g chat_groups;
  m record;
  link text;
  existing uuid;
  n integer;
begin
  select * into g from chat_groups where id = new.group_id;
  link := '/group/' || g.id;
  update chat_groups set updated_at = now() where id = g.id;
  for m in select user_id from chat_group_members where group_id = g.id and user_id <> new.sender_id loop
    if is_blocked_between(m.user_id, new.sender_id) then continue; end if;
    select id, count into existing, n from notifications
    where user_id = m.user_id and kind = 'group' and url = link and read_at is null
    order by created_at desc limit 1;
    if existing is null then
      insert into notifications (user_id, actor_id, kind, title, body, url)
      values (m.user_id, new.sender_id, 'group', g.name,
              display_name_of(new.sender_id) || ': ' ||
                case when new.has_spoiler then '(spoiler)' else left(new.body, 150) end, link);
    else
      update notifications set
        count = n + 1, actor_id = new.sender_id,
        title = g.name || ' · ' || (n + 1) || ' yeni mesaj',
        body = display_name_of(new.sender_id) || ': ' ||
               case when new.has_spoiler then '(spoiler)' else left(new.body, 150) end,
        created_at = now(), sent_at = null
      where id = existing;
    end if;
  end loop;
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
    body := '{}'::jsonb,
    headers := internal_headers()
  );
  return new;
end; $$;

create or replace function send_event_reminders() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare e record; r record; n int := 0;
begin
  for e in select * from group_events where not reminded and starts_at between now() and now() + interval '60 minutes' loop
    for r in select user_id from group_event_rsvps where event_id = e.id and response in ('yes', 'maybe') loop
      insert into notifications (user_id, actor_id, kind, title, body, url)
      values (r.user_id, null, 'group', 'Birazdan: ' || e.title,
              to_char(e.starts_at at time zone 'Europe/Istanbul', 'HH24:MI') || '''de başlıyor', '/group/' || e.group_id);
      n := n + 1;
    end loop;
    update group_events set reminded = true where id = e.id;
  end loop;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return n;
end; $$;

select cron.schedule('person-releases', '0 6 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/person-releases',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
select cron.schedule('release-calendar', '0 4 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/release-calendar',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
select cron.schedule('availability-watch', '0 5 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/availability-watch',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
select cron.schedule('price-watch', '0 6 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/price-watch',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);

-- 4) Toplu işlemlere üst sınır.
create or replace function import_library(p_items jsonb)
returns int
language plpgsql
security invoker
set search_path = public
as $fn$
declare n int;
begin
  if jsonb_array_length(p_items) > 1000 then
    raise exception 'Tek seferde en fazla 1000 içerik aktarılabilir';
  end if;
  with rows as (
    select (x->>'media_id')::uuid as media_id,
           (x->>'status')::library_status as status,
           nullif(x->>'rating', '')::smallint as rating
    from jsonb_array_elements(p_items) x
  ), upserted as (
    insert into user_library (user_id, media_id, status, rating, source, updated_at)
    select auth.uid(), media_id, status, rating, 'import', now() from rows
    on conflict (user_id, media_id) do update
      set status = excluded.status,
          rating = coalesce(excluded.rating, user_library.rating)
    returning 1
  )
  select count(*)::int into n from upserted;
  return n;
end; $fn$;
grant execute on function import_library(jsonb) to authenticated;

-- Grup açmaya günlük sınır (spam grupları önler).
create or replace function create_chat_group(p_name text, p_media uuid, p_list uuid, p_members uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  me uuid := auth.uid();
  gid uuid;
begin
  if me is null then raise exception 'Giriş gerekli'; end if;
  if (select count(*) from chat_groups where created_by = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Bugün çok fazla grup açtın; yarın tekrar dene';
  end if;
  if coalesce(array_length(p_members, 1), 0) > 50 then
    raise exception 'Bir grupta en fazla 50 kişi olabilir';
  end if;
  insert into chat_groups (name, media_id, list_id, created_by)
  values (trim(p_name), p_media,
          (select id from lists where id = p_list and (is_public or user_id = me)), me)
  returning id into gid;
  insert into chat_group_members (group_id, user_id, role) values (gid, me, 'owner');
  perform add_group_members(gid, p_members);
  return gid;
end;
$fn$;

-- 5) Performans: büyüyecek tablolar için eksik indeksler.
create index if not exists user_library_user_updated_idx on user_library (user_id, updated_at desc);
create index if not exists user_library_media_idx on user_library (media_id);
create index if not exists notifications_unread_idx on notifications (user_id) where read_at is null;
create index if not exists notifications_user_url_idx on notifications (user_id, url);
create index if not exists follows_following_idx on follows (following_id);
create index if not exists recommendations_from_user_idx on recommendations (from_user, created_at desc);
create index if not exists reviews_user_idx on reviews (user_id, created_at desc);
create index if not exists chat_groups_created_by_idx on chat_groups (created_by, created_at desc);

-- Okunmuş eski bildirimler birikmesin.
select cron.schedule('notifications-cleanup', '30 3 * * *', $$
  delete from notifications where read_at is not null and created_at < now() - interval '90 days';
$$);
