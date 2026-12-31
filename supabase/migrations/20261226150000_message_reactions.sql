-- Mesaja tepki (❤️ 😂 … ya da KLIPY çıkartması): kişi ve grup sohbetindeki mesajlara ve öneri kartlarına, kişi başına en çok bir tepki.
-- Tepkileri yalnızca mesajı görebilenler (sohbettekiler) görür. Bildirim gitmez.

create table message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references recommendation_messages on delete cascade,
  group_message_id uuid references chat_group_messages on delete cascade,
  -- Kişi sohbetindeki öneri kartı.
  recommendation_id uuid references recommendations on delete cascade,
  target_id uuid not null generated always as (coalesce(message_id, group_message_id, recommendation_id)) stored,
  user_id uuid not null references profiles on delete cascade,
  -- Uygulamadaki liste: lib/reaction-emojis.ts
  emoji text check (emoji in (
    '❤️', '😂', '👍', '😮', '😢', '🔥', '👏', '🤣', '😊', '😄', '😁', '😅',
    '🙂', '😉', '😍', '🥰', '😘', '🤩', '🥳', '😎', '🤓', '🤔', '🤨', '🧐',
    '😏', '😐', '😑', '🙄', '😬', '😳', '🥹', '🥺', '😭', '😔', '😞', '😩',
    '😤', '😡', '🤬', '🤯', '😱', '😨', '😰', '🫣', '🤭', '🤫', '🫡', '🤗',
    '😴', '🥱', '🤤', '😋', '😜', '🤪', '🫠', '😇', '🤢', '🤮', '🤒', '🤡',
    '💀', '👻', '👽', '🤖', '💩', '😺', '👎', '👌', '✌️', '🤞', '🤙', '💪',
    '🙏', '🙌', '🫶', '🤝', '👋', '🤷', '🤦', '👀', '💯', '✅', '❌', '❓',
    '❗', '💔', '💙', '💚', '💛', '💜', '🖤', '🤍', '✨', '⭐', '🎉', '🎂',
    '🏆', '🎯', '🎬', '🍿', '📺', '🎮', '📚', '🎵', '🎧', '☕', '🍕', '🍻',
    '🌹', '🌙', '☀️', '🌈', '⚡', '💡', '⏰', '🚀'
  )),
  -- Klipy'nin adresinden gösterilir, kopyalanmaz (sohbetteki çıkartma gibi).
  sticker jsonb,
  created_at timestamptz not null default now(),
  check (num_nonnulls(message_id, group_message_id, recommendation_id) = 1),
  check (num_nonnulls(emoji, sticker) = 1),
  unique (target_id, user_id)
);
create index on message_reactions (user_id);
create index on message_reactions (message_id) where message_id is not null;
create index on message_reactions (group_message_id) where group_message_id is not null;
create index on message_reactions (recommendation_id) where recommendation_id is not null;
alter table message_reactions enable row level security;
-- Mesajın kendi görme kuralı geçerli: mesajı göremeyen tepkisini de göremez. Yazma yalnızca react_message ile.
create policy "mesajı gören tepkisini görür" on message_reactions for select to authenticated using (
  exists (select 1 from recommendation_messages m where m.id = message_id)
  or exists (select 1 from chat_group_messages m where m.id = group_message_id)
  or exists (select 1 from recommendations r where r.id = recommendation_id and auth.uid() in (r.from_user, r.to_user))
);
alter publication supabase_realtime add table message_reactions;
create trigger write_rate_limit before insert on message_reactions for each row execute function write_rate_limit('300', '600');

-- Tepki ver ya da değiştir; ikisi de boşsa tepkini kaldır.
-- p_kind: message (kişi sohbeti mesajı), group (grup mesajı), recommendation (sohbetteki öneri kartı).
create or replace function react_message(p_id uuid, p_kind text, p_emoji text default null, p_sticker jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  rid uuid;
  st jsonb;
begin
  if p_kind is null or p_kind not in ('message', 'group', 'recommendation') then raise exception 'invalid_kind'; end if;
  if p_emoji is null and p_sticker is null then
    delete from message_reactions where user_id = me and p_id = case p_kind
      when 'group' then group_message_id when 'recommendation' then recommendation_id else message_id end;
    return null;
  end if;
  -- Kilit: aynı anda silinen mesajda tepki kalmasın.
  if p_kind = 'group' then
    perform 1 from chat_group_messages m
    where m.id = p_id and m.deleted_at is null and is_group_member(m.group_id, me) for share of m;
  elsif p_kind = 'recommendation' then
    perform 1 from recommendations r
    where r.id = p_id and me in (r.from_user, r.to_user) and not is_blocked_between(r.from_user, r.to_user) for share of r;
  else
    perform 1 from recommendation_messages m join recommendations r on r.id = m.recommendation_id
    where m.id = p_id and m.deleted_at is null and me in (r.from_user, r.to_user)
      and not is_blocked_between(r.from_user, r.to_user) for share of m;
  end if;
  if not found then raise exception 'message_not_found'; end if;
  if exists (select 1 from message_mutes where user_id = me and until > now()) then
    raise exception 'messaging_restricted';
  end if;

  if p_sticker is not null then
    if jsonb_typeof(p_sticker) <> 'object' or p_sticker->>'kind' is distinct from 'sticker'
       or coalesce(p_sticker->>'url', '') !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9/_.-]+$' then
      raise exception 'invalid_sticker';
    end if;
    -- Yalnızca bilinen alanlar saklanır.
    st := jsonb_build_object(
      'kind', 'sticker',
      'slug', left(coalesce(p_sticker->>'slug', ''), 120),
      'url', p_sticker->>'url',
      'width', case when coalesce(p_sticker->>'width', '') ~ '^[0-9]{1,4}$' then (p_sticker->>'width')::int else 1 end,
      'height', case when coalesce(p_sticker->>'height', '') ~ '^[0-9]{1,4}$' then (p_sticker->>'height')::int else 1 end);
  end if;

  -- Var olan tepki yerinde değişir; yoksa eklenir (aynı anda iki istekte benzersizlik kuralı korur).
  insert into message_reactions as x (message_id, group_message_id, recommendation_id, user_id, emoji, sticker)
  values (case when p_kind = 'message' then p_id end, case when p_kind = 'group' then p_id end,
          case when p_kind = 'recommendation' then p_id end, me, p_emoji, st)
  on conflict (target_id, user_id) do update set emoji = excluded.emoji, sticker = excluded.sticker, created_at = now()
  returning x.id into rid;
  return rid;
end; $$;
revoke execute on function react_message(uuid, text, text, jsonb) from public, anon;
grant execute on function react_message(uuid, text, text, jsonb) to authenticated;

-- Silinen mesajın tepkileri de gider.
create or replace function drop_message_reactions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from message_reactions where target_id = new.id;
  return null;
end; $$;
revoke all on function drop_message_reactions() from public, anon, authenticated;
create trigger drop_reactions after update of deleted_at on recommendation_messages
  for each row when (new.deleted_at is not null) execute function drop_message_reactions();
create trigger drop_reactions after update of deleted_at on chat_group_messages
  for each row when (new.deleted_at is not null) execute function drop_message_reactions();
