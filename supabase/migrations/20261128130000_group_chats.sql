-- 1) Liste önerisi: öneri artık bir içerik ya da (herkese açık) bir liste olabilir; altındaki sohbet aynı.
-- 2) Grup sohbetleri: bir kitap / film / makale (ya da liste) etrafında arkadaşlarla toplu tartışma.

-- ---------------------------------------------------------------- 1) Liste önerisi
alter table recommendations alter column media_id drop not null;
alter table recommendations add column list_id uuid references lists on delete cascade;
alter table recommendations add constraint recommendations_one_target
  check ((media_id is null) <> (list_id is null));

drop policy "öneri gönder" on recommendations;
create policy "öneri gönder" on recommendations for insert with check (
  auth.uid() = from_user
  and from_user <> to_user
  and not is_blocked_between(from_user, to_user)
  and is_mutual_follow(from_user, to_user)
  -- Gizli liste gönderilemez (alan göremezdi).
  and (list_id is null or exists (select 1 from lists l where l.id = list_id and l.is_public))
);

create or replace function on_recommendation_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify(new.to_user, new.from_user, 'recommendation',
    display_name_of(new.from_user) ||
      case when new.list_id is not null then ' sana bir liste gönderdi' else ' sana bir öneri gönderdi' end,
    coalesce((select title from media_items where id = new.media_id), (select title from lists where id = new.list_id), '')
      || coalesce(' — “' || new.note || '”', ''),
    '/recommendation/' || new.id);
  return new;
end; $$;

drop function if exists my_recommendation_threads();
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
  list_id uuid,
  list_title text,
  list_count int,
  list_covers text[],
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
         li.id, li.title,
         (select count(*)::int from list_items x where x.list_id = li.id),
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = li.id and mm.poster_url is not null order by x.position limit 4) c), '{}'),
         lm.body, lm.created_at, lm.sender_id,
         (select count(*) from recommendation_messages x
           where x.recommendation_id = r.id and x.sender_id <> auth.uid() and x.read_at is null)
  from recommendations r
  join profiles p on p.id = case when r.to_user = auth.uid() then r.from_user else r.to_user end
  left join media_items m on m.id = r.media_id
  left join lists li on li.id = r.list_id
  left join lateral (
    select body, created_at, sender_id from recommendation_messages
    where recommendation_id = r.id order by created_at desc limit 1
  ) lm on true
  where auth.uid() in (r.from_user, r.to_user)
    and not is_blocked_between(r.from_user, r.to_user)
    and (m.id is not null or li.id is not null)
  order by coalesce(lm.created_at, r.created_at) desc
  limit 200;
$$;
grant execute on function my_recommendation_threads() to authenticated;

-- ---------------------------------------------------------------- 2) Gruplar
create table chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  media_id uuid references media_items on delete set null,
  list_id uuid references lists on delete set null,
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table chat_group_members (
  group_id uuid not null references chat_groups on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on chat_group_members (user_id);

create table chat_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references chat_groups on delete cascade,
  sender_id uuid not null default auth.uid() references profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  has_spoiler boolean not null default false,
  created_at timestamptz not null default now()
);
create index on chat_group_messages (group_id, created_at);

create or replace function is_group_member(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from chat_group_members where group_id = p_group and user_id = p_user);
$$;
grant execute on function is_group_member(uuid, uuid) to authenticated;

alter table chat_groups enable row level security;
create policy "grubu gör" on chat_groups for select using (is_group_member(id, auth.uid()));
create policy "grubu düzenle" on chat_groups for update
  using (exists (select 1 from chat_group_members m where m.group_id = id and m.user_id = auth.uid() and m.role = 'owner'))
  with check (true);
revoke update on chat_groups from authenticated, anon;
grant update (name, updated_at) on chat_groups to authenticated;

alter table chat_group_members enable row level security;
create policy "üyeleri gör" on chat_group_members for select using (is_group_member(group_id, auth.uid()));
-- Ayrılmak (kendi satırı) ya da sahibin üye çıkarması.
create policy "gruptan çık" on chat_group_members for delete using (
  user_id = auth.uid()
  or exists (select 1 from chat_group_members m where m.group_id = chat_group_members.group_id
             and m.user_id = auth.uid() and m.role = 'owner')
);
create policy "okundu yap" on chat_group_members for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on chat_group_members from authenticated, anon;
grant update (last_read_at) on chat_group_members to authenticated;
-- Üye ekleme yalnızca aşağıdaki fonksiyonlarla (karşılıklı takip kontrolü orada).

alter table chat_group_messages enable row level security;
create policy "mesajları gör" on chat_group_messages for select using (is_group_member(group_id, auth.uid()));
create policy "mesaj yaz" on chat_group_messages for insert
  with check (sender_id = auth.uid() and is_group_member(group_id, auth.uid()));
alter publication supabase_realtime add table chat_group_messages;

-- Davet edilebilecekler: karşılıklı takipleşilen ve aralarında engel olmayanlar.
create or replace function add_group_members(p_group uuid, p_users uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  u uuid;
  added int := 0;
  g chat_groups;
begin
  if not is_group_member(p_group, me) then raise exception 'Bu grubun üyesi değilsin'; end if;
  select * into g from chat_groups where id = p_group;
  if (select count(*) from chat_group_members where group_id = p_group) + coalesce(array_length(p_users, 1), 0) > 50 then
    raise exception 'Bir grupta en fazla 50 kişi olabilir';
  end if;
  foreach u in array coalesce(p_users, '{}') loop
    if u <> me and is_mutual_follow(me, u) and not is_blocked_between(me, u) then
      insert into chat_group_members (group_id, user_id) values (p_group, u) on conflict do nothing;
      if found then
        added := added + 1;
        perform notify(u, me, 'group', display_name_of(me) || ' seni bir gruba ekledi', g.name, '/group/' || p_group);
      end if;
    end if;
  end loop;
  update chat_groups set updated_at = now() where id = p_group;
  return added;
end;
$$;
grant execute on function add_group_members(uuid, uuid[]) to authenticated;

create or replace function create_chat_group(p_name text, p_media uuid, p_list uuid, p_members uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  gid uuid;
begin
  if me is null then raise exception 'Giriş gerekli'; end if;
  insert into chat_groups (name, media_id, list_id, created_by)
  values (trim(p_name), p_media,
          (select id from lists where id = p_list and (is_public or user_id = me)), me)
  returning id into gid;
  insert into chat_group_members (group_id, user_id, role) values (gid, me, 'owner');
  perform add_group_members(gid, p_members);
  return gid;
end;
$$;
grant execute on function create_chat_group(text, uuid, uuid, uuid[]) to authenticated;

-- Sahip ayrılırsa en eski üye sahip olur; kimse kalmazsa grup silinir.
create or replace function on_group_member_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from chat_group_members where group_id = old.group_id) then
    delete from chat_groups where id = old.group_id;
  elsif old.role = 'owner' and not exists (
    select 1 from chat_group_members where group_id = old.group_id and role = 'owner') then
    update chat_group_members set role = 'owner'
    where (group_id, user_id) = (select group_id, user_id from chat_group_members
                                 where group_id = old.group_id order by joined_at limit 1);
  end if;
  return null;
end; $$;
create trigger chat_group_members_left after delete on chat_group_members
  for each row execute function on_group_member_left();

-- Yeni mesaj: diğer üyelere bildirim, grup başına tek satır (okunmamışsa güncellenir).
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
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
end; $$;
create trigger chat_group_messages_notify after insert on chat_group_messages
  for each row execute function on_group_message_notify();

-- Gruplarım: konu (içerik/liste), üye sayısı, son mesaj ve okunmamış.
create or replace function my_groups()
returns table (
  id uuid,
  name text,
  role text,
  media_id uuid,
  media_type media_type,
  media_title text,
  poster_url text,
  list_id uuid,
  list_title text,
  member_count int,
  member_avatars text[],
  last_message text,
  last_message_at timestamptz,
  last_sender text,
  last_spoiler boolean,
  unread bigint,
  updated_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select g.id, g.name, me.role, m.id, m.type, m.title, m.poster_url, li.id, li.title,
         (select count(*)::int from chat_group_members x where x.group_id = g.id),
         coalesce((select array_agg(p.avatar_url) from (
           select pr.avatar_url from chat_group_members x join profiles pr on pr.id = x.user_id
           where x.group_id = g.id and x.user_id <> auth.uid() order by x.joined_at limit 3) p), '{}'),
         lm.body, lm.created_at, lm.sender, lm.has_spoiler,
         (select count(*) from chat_group_messages x
           where x.group_id = g.id and x.sender_id <> auth.uid() and x.created_at > me.last_read_at),
         g.updated_at
  from chat_group_members me
  join chat_groups g on g.id = me.group_id
  left join media_items m on m.id = g.media_id
  left join lists li on li.id = g.list_id
  left join lateral (
    select x.body, x.created_at, coalesce(pr.display_name, pr.username) as sender, x.has_spoiler
    from chat_group_messages x join profiles pr on pr.id = x.sender_id
    where x.group_id = g.id order by x.created_at desc limit 1
  ) lm on true
  where me.user_id = auth.uid()
  order by coalesce(lm.created_at, g.updated_at) desc
  limit 200;
$$;
grant execute on function my_groups() to authenticated;
