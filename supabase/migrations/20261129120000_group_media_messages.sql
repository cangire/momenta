-- Grup sohbetine içerik gönderme (Reels'ten "bunu izleyelim mi?"): mesaja bir içerik eklenebilir; adı ve posteri
-- sunucuda kopyalanır (realtime ile anında gelir). Yazısız da olabilir.

alter table chat_group_messages add column media_id uuid references media_items on delete set null, add column media jsonb;
alter table chat_group_messages drop constraint chat_group_messages_body_check;
alter table chat_group_messages add constraint chat_group_messages_body_check
  check (char_length(body) <= 2000 and (char_length(body) >= 1 or meme_id is not null or media_id is not null));

create or replace function group_message_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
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
  if new.meme_id is null and new.media_id is null and char_length(coalesce(new.body, '')) = 0 then
    raise exception 'Boş mesaj gönderilemez';
  end if;
  return new;
end; $$;
drop trigger chat_group_messages_meme on chat_group_messages;
create trigger chat_group_messages_snapshot before insert on chat_group_messages
  for each row execute function group_message_snapshot();

-- Bildirim / liste önizlemesi: yazısız içerik mesajı.
create or replace function message_preview(p_body text, p_meme jsonb) returns text
language sql immutable as $$
  select case
    when coalesce(p_body, '') <> '' then p_body
    when p_meme is not null then '🎞️ GIF gönderdi'
    else '🎬 bir içerik paylaştı' end;
$$;
