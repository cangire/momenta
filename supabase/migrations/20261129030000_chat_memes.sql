-- Sohbetlerde meme / GIF: mesaja bir meme eklenebilir (yazısız da olabilir) + yıldızlanan memeler.
-- Mesajda memenin bir kopyası (jsonb) tutulur: realtime ile anında gelir, ek sorgu gerekmez. Meme silinince
-- (ör. moderasyon) mesajlardaki kopya da temizlenir.

create table meme_stars (
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  meme_id uuid not null references memes on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, meme_id)
);
alter table meme_stars enable row level security;
create policy "kendi yıldızların" on meme_stars for select using (auth.uid() = user_id);
create policy "yıldızla" on meme_stars for insert with check (auth.uid() = user_id);
create policy "yıldızı kaldır" on meme_stars for delete using (auth.uid() = user_id);

alter table recommendation_messages add column meme_id uuid references memes on delete set null, add column meme jsonb;
alter table chat_group_messages add column meme_id uuid references memes on delete set null, add column meme jsonb;
alter table recommendation_messages drop constraint recommendation_messages_body_check;
alter table recommendation_messages add constraint recommendation_messages_body_check
  check (char_length(body) <= 2000 and (char_length(body) >= 1 or meme_id is not null));
alter table chat_group_messages drop constraint chat_group_messages_body_check;
alter table chat_group_messages add constraint chat_group_messages_body_check
  check (char_length(body) <= 2000 and (char_length(body) >= 1 or meme_id is not null));

-- Mesaja eklenen memenin kopyası sunucuda yazılır (istemcinin gönderdiği jsonb'ye güvenilmez).
create or replace function message_meme_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
declare m memes;
begin
  new.meme := null;
  if new.meme_id is not null then
    select * into m from memes where id = new.meme_id;
    if m.id is null or is_blocked_between(new.sender_id, m.user_id) then
      new.meme_id := null;
    else
      new.meme := jsonb_build_object('id', m.id, 'imageUrl', m.image_url, 'aspect', m.aspect,
        'topText', m.top_text, 'bottomText', m.bottom_text);
    end if;
  end if;
  if new.meme_id is null and char_length(coalesce(new.body, '')) = 0 then
    raise exception 'Boş mesaj gönderilemez';
  end if;
  return new;
end; $$;
create trigger recommendation_messages_meme before insert on recommendation_messages
  for each row execute function message_meme_snapshot();
create trigger chat_group_messages_meme before insert on chat_group_messages
  for each row execute function message_meme_snapshot();

create or replace function clear_deleted_meme() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update recommendation_messages set meme = null where meme_id = old.id;
  update chat_group_messages set meme = null where meme_id = old.id;
  return old;
end; $$;
create trigger memes_clear_messages before delete on memes for each row execute function clear_deleted_meme();

-- Bildirim / önizleme metni: yazısız meme mesajı "GIF gönderdi".
create or replace function message_preview(p_body text, p_meme jsonb) returns text
language sql immutable as $$
  select case
    when coalesce(p_body, '') <> '' then p_body
    when p_meme is not null then '🎞️ GIF gönderdi'
    else '' end;
$$;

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
    perform notify(target, new.sender_id, 'message', display_name_of(new.sender_id), message_preview(new.body, new.meme), link);
  else
    update notifications set
      count = n + 1,
      actor_id = new.sender_id,
      title = display_name_of(new.sender_id) || ' · ' || (n + 1) || ' yeni mesaj',
      body = left(message_preview(new.body, new.meme), 180),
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
                case when new.has_spoiler then '(spoiler)' else left(message_preview(new.body, new.meme), 150) end, link);
    else
      update notifications set
        count = n + 1, actor_id = new.sender_id,
        title = g.name || ' · ' || (n + 1) || ' yeni mesaj',
        body = display_name_of(new.sender_id) || ': ' ||
               case when new.has_spoiler then '(spoiler)' else left(message_preview(new.body, new.meme), 150) end,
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

-- Sohbette GIF seçici: bir içeriğin memeleri + yıldızlıların, en popüler önce.
create or replace function my_starred_memes(p_limit int default 60)
returns table (id uuid, image_url text, aspect real, top_text text, bottom_text text, media_title text)
language sql stable security invoker set search_path = public as $$
  select x.id, x.image_url, x.aspect, x.top_text, x.bottom_text, m.title
  from meme_stars s
  join memes x on x.id = s.meme_id
  join media_items m on m.id = x.media_id
  where s.user_id = auth.uid()
  order by s.created_at desc
  limit least(p_limit, 200);
$$;
revoke execute on function my_starred_memes(int) from public, anon;
grant execute on function my_starred_memes(int) to authenticated;
