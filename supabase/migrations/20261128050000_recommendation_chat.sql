-- Öneri sohbeti: her önerinin altında, öneren ile alan arasında mesajlaşma.

-- Karşılıklı takip: öneri ve sohbet yalnızca birbirini takip edenler arasında (yabancılardan spam olmasın).
create or replace function is_mutual_follow(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from follows where follower_id = a and following_id = b)
     and exists (select 1 from follows where follower_id = b and following_id = a);
$$;

drop policy "öneri gönder" on recommendations;
create policy "öneri gönder" on recommendations for insert with check (
  auth.uid() = from_user
  and from_user <> to_user
  and not is_blocked_between(from_user, to_user)
  and is_mutual_follow(from_user, to_user)
);
-- Gönderen de kendi önerilerini görebilir (sohbet için) — mevcut "önerileri gör" politikası zaten iki tarafı kapsıyor.

create table recommendation_messages (
  id uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null references recommendations on delete cascade,
  sender_id uuid not null references profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on recommendation_messages (recommendation_id, created_at);
alter table recommendation_messages enable row level security;

-- Konuşmanın iki tarafından biri mi?
create or replace function is_recommendation_participant(p_rec uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from recommendations r
    where r.id = p_rec and p_user in (r.from_user, r.to_user)
      and not is_blocked_between(r.from_user, r.to_user)
  );
$$;

create policy "sohbeti gör" on recommendation_messages for select
  using (is_recommendation_participant(recommendation_id, auth.uid()));
create policy "mesaj gönder" on recommendation_messages for insert
  with check (auth.uid() = sender_id and is_recommendation_participant(recommendation_id, auth.uid()));
-- Alıcı yalnızca okundu bilgisini güncelleyebilir (gövdeyi değil).
create policy "okundu yap" on recommendation_messages for update
  using (is_recommendation_participant(recommendation_id, auth.uid()) and sender_id <> auth.uid())
  with check (is_recommendation_participant(recommendation_id, auth.uid()) and sender_id <> auth.uid());
revoke update on recommendation_messages from authenticated, anon;
grant update (read_at) on recommendation_messages to authenticated;

-- Canlı mesajlar (Realtime RLS'e uyar: yalnızca iki taraf alır).
alter publication supabase_realtime add table recommendation_messages;

-- Kutu: gelen ve gönderilen öneriler, karşı taraf, içerik, son mesaj ve okunmamış sayısı.
create or replace function my_recommendation_threads()
returns table (
  id uuid,
  direction text,
  created_at timestamptz,
  note text,
  rec_read_at timestamptz,
  other_id uuid,
  other_username text,
  other_display_name text,
  other_avatar_url text,
  media_id uuid,
  media_type media_type,
  media_title text,
  poster_url text,
  media_year int,
  last_message text,
  last_message_at timestamptz,
  last_sender_id uuid,
  unread bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select r.id,
         case when r.to_user = auth.uid() then 'received' else 'sent' end,
         r.created_at, r.note, r.read_at,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, m.year,
         lm.body, lm.created_at, lm.sender_id,
         (select count(*) from recommendation_messages x
           where x.recommendation_id = r.id and x.sender_id <> auth.uid() and x.read_at is null)
  from recommendations r
  join profiles p on p.id = case when r.to_user = auth.uid() then r.from_user else r.to_user end
  join media_items m on m.id = r.media_id
  left join lateral (
    select body, created_at, sender_id from recommendation_messages
    where recommendation_id = r.id order by created_at desc limit 1
  ) lm on true
  where auth.uid() in (r.from_user, r.to_user)
    and not is_blocked_between(r.from_user, r.to_user)
  order by coalesce(lm.created_at, r.created_at) desc
  limit 200;
$$;
grant execute on function my_recommendation_threads() to authenticated;
