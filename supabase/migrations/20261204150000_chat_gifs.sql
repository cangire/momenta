-- Sohbette GIF ve çıkartma (KLIPY). Mesaja `gif` eklenebilir: {kind: gif|sticker, slug, url, width, height}.
-- Medya Klipy'nin adresinden gösterilir (kopyalanmaz); sunucu yalnızca Klipy adreslerini kabul eder.

alter table recommendation_messages add column if not exists gif jsonb;
alter table chat_group_messages add column if not exists gif jsonb;

alter table recommendation_messages drop constraint recommendation_messages_body_check;
alter table recommendation_messages add constraint recommendation_messages_body_check
  check (char_length(body) <= 2000 and (char_length(body) >= 1 or meme_id is not null or gif is not null));
alter table chat_group_messages drop constraint chat_group_messages_body_check;
alter table chat_group_messages add constraint chat_group_messages_body_check
  check (char_length(body) <= 2000
    and (char_length(body) >= 1 or meme_id is not null or media_id is not null or gif is not null));

CREATE OR REPLACE FUNCTION public.message_meme_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- Sohbette GIF / çıkartma (KLIPY): yalnızca Klipy medya adresi kabul edilir, alanlar sunucuda yeniden yazılır.
  if new.gif is not null then
    if jsonb_typeof(new.gif) <> 'object'
       or coalesce(new.gif->>'url', '') !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9/_.-]+$'
       or coalesce(new.gif->>'kind', '') not in ('gif', 'sticker') then
      new.gif := null;
    else
      new.gif := jsonb_build_object(
        'kind', new.gif->>'kind',
        'slug', left(coalesce(new.gif->>'slug', ''), 120),
        'url', new.gif->>'url',
        'width', case when coalesce(new.gif->>'width', '') ~ '^[0-9]{1,4}$' then (new.gif->>'width')::int else 1 end,
        'height', case when coalesce(new.gif->>'height', '') ~ '^[0-9]{1,4}$' then (new.gif->>'height')::int else 1 end);
    end if;
  end if;
  if new.meme_id is null and new.gif is null and char_length(coalesce(new.body, '')) = 0 then
    raise exception 'Boş mesaj gönderilemez';
  end if;
  return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.group_message_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m memes; mi media_items;
begin
  new.meme := null;
  new.media := null;
  if new.meme_id is not null then
    select * into m from memes where id = new.meme_id;
    if m.id is null or is_blocked_between(new.sender_id, m.user_id) then
      new.meme_id := null;
    else
      new.meme := jsonb_build_object('id', m.id, 'imageUrl', m.image_url, 'aspect', m.aspect,
        'topText', m.top_text, 'bottomText', m.bottom_text);
    end if;
  end if;
  if new.media_id is not null then
    select * into mi from media_items where id = new.media_id;
    if mi.id is null then
      new.media_id := null;
    else
      new.media := jsonb_build_object('id', mi.id, 'type', mi.type, 'title', mi.title, 'posterUrl', mi.poster_url,
        'year', mi.year);
    end if;
  end if;
  -- Sohbette GIF / çıkartma (KLIPY): yalnızca Klipy medya adresi kabul edilir, alanlar sunucuda yeniden yazılır.
  if new.gif is not null then
    if jsonb_typeof(new.gif) <> 'object'
       or coalesce(new.gif->>'url', '') !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9/_.-]+$'
       or coalesce(new.gif->>'kind', '') not in ('gif', 'sticker') then
      new.gif := null;
    else
      new.gif := jsonb_build_object(
        'kind', new.gif->>'kind',
        'slug', left(coalesce(new.gif->>'slug', ''), 120),
        'url', new.gif->>'url',
        'width', case when coalesce(new.gif->>'width', '') ~ '^[0-9]{1,4}$' then (new.gif->>'width')::int else 1 end,
        'height', case when coalesce(new.gif->>'height', '') ~ '^[0-9]{1,4}$' then (new.gif->>'height')::int else 1 end);
    end if;
  end if;
  if new.meme_id is null and new.media_id is null and new.gif is null and char_length(coalesce(new.body, '')) = 0 then
    raise exception 'Boş mesaj gönderilemez';
  end if;
  return new;
end; $function$;

-- Bildirim önizlemesi: çıkartma ayrı yazılır (GIF ve meme "GIF gönderdi").
create or replace function message_preview(p_body text, p_meme jsonb) returns text
language sql immutable as $$
  select case
    when coalesce(p_body, '') <> '' then p_body
    when p_meme->>'kind' = 'sticker' then '🩷 çıkartma gönderdi'
    when p_meme is not null then '🎞️ GIF gönderdi'
    else '🎬 bir içerik paylaştı' end;
$$;

create or replace function message_preview(p_body text, p_meme jsonb, p_en boolean) returns text
language sql immutable as $$
  select case when not p_en then message_preview(p_body, p_meme)
    when coalesce(p_body, '') <> '' then p_body
    when p_meme->>'kind' = 'sticker' then '🩷 sent a sticker'
    when p_meme is not null then '🎞️ sent a GIF'
    else '🎬 shared something' end;
$$;

CREATE OR REPLACE FUNCTION public.on_message_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  r recommendations;
  target uuid;
  link text;
  existing uuid;
  n integer;
  en boolean;
begin
  select * into r from recommendations where id = new.recommendation_id;
  target := case when new.sender_id = r.from_user then r.to_user else r.from_user end;
  link := '/recommendation/' || r.id;

  if target is null or target = new.sender_id or is_blocked_between(target, new.sender_id) then
    return new;
  end if;
  en := is_en(target);

  select id, count into existing, n from notifications
  where user_id = target and kind = 'message' and url = link and read_at is null
  order by created_at desc limit 1;

  if existing is null then
    perform notify(target, new.sender_id, 'message', display_name_of(new.sender_id),
      message_preview(new.body, coalesce(new.meme, new.gif), en), link);
  else
    update notifications set
      count = n + 1,
      actor_id = new.sender_id,
      title = display_name_of(new.sender_id) || ' · ' || (n + 1) || case when en then ' new messages' else ' yeni mesaj' end,
      body = left(message_preview(new.body, coalesce(new.meme, new.gif), en), 180),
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
end; $function$;

CREATE OR REPLACE FUNCTION public.on_group_message_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  g chat_groups;
  m record;
  link text;
  existing uuid;
  n integer;
  en boolean;
begin
  select * into g from chat_groups where id = new.group_id;
  link := '/group/' || g.id;
  update chat_groups set updated_at = now() where id = g.id;
  for m in select user_id from chat_group_members where group_id = g.id and user_id <> new.sender_id loop
    if is_blocked_between(m.user_id, new.sender_id) then continue; end if;
    en := is_en(m.user_id);
    select id, count into existing, n from notifications
    where user_id = m.user_id and kind = 'group' and url = link and read_at is null
    order by created_at desc limit 1;
    if existing is null then
      insert into notifications (user_id, actor_id, kind, title, body, url)
      values (m.user_id, new.sender_id, 'group', g.name,
              display_name_of(new.sender_id) || ': ' ||
                case when new.has_spoiler then '(spoiler)' else left(message_preview(new.body, coalesce(new.meme, new.gif), en), 150) end, link);
    else
      update notifications set
        count = n + 1, actor_id = new.sender_id,
        title = g.name || ' · ' || (n + 1) || case when en then ' new messages' else ' yeni mesaj' end,
        body = display_name_of(new.sender_id) || ': ' ||
               case when new.has_spoiler then '(spoiler)' else left(message_preview(new.body, coalesce(new.meme, new.gif), en), 150) end,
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
end; $function$;
