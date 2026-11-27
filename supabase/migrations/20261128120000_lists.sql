-- Paylaşılabilir listeler: her türden içerik (film, oyun, albüm, podcast…), sıralı, notlu.
-- Herkese açık listeler profilde ve takipçilerin Akış'ında görünür, beğenilebilir, link olarak paylaşılır.

create table lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 100),
  description text check (char_length(description) <= 500),
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on lists (user_id, updated_at desc);

create table list_items (
  list_id uuid not null references lists on delete cascade,
  media_id uuid not null references media_items on delete cascade,
  position integer not null default 0,
  note text check (char_length(note) <= 280),
  added_at timestamptz not null default now(),
  primary key (list_id, media_id)
);
create index on list_items (list_id, position);

create table list_likes (
  list_id uuid not null references lists on delete cascade,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);

-- Liste görülebilir mi: sahibi ya da (herkese açık ve aralarında engel yok).
create or replace function can_see_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from lists l
    where l.id = p_list
      and (l.user_id = auth.uid() or (l.is_public and not is_blocked_between(auth.uid(), l.user_id)))
  );
$$;
grant execute on function can_see_list(uuid) to authenticated;

create or replace function owns_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from lists where id = p_list and user_id = auth.uid());
$$;
grant execute on function owns_list(uuid) to authenticated;

alter table lists enable row level security;
create policy "listeleri gör" on lists for select
  using (user_id = auth.uid() or (is_public and not is_blocked_between(auth.uid(), user_id)));
create policy "liste oluştur" on lists for insert with check (user_id = auth.uid());
create policy "liste düzenle" on lists for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "liste sil" on lists for delete using (user_id = auth.uid());

alter table list_items enable row level security;
create policy "liste öğelerini gör" on list_items for select using (can_see_list(list_id));
create policy "listeye ekle" on list_items for insert with check (owns_list(list_id));
create policy "liste öğesini düzenle" on list_items for update using (owns_list(list_id)) with check (owns_list(list_id));
create policy "listeden çıkar" on list_items for delete using (owns_list(list_id));

alter table list_likes enable row level security;
create policy "beğenileri gör" on list_likes for select using (can_see_list(list_id));
create policy "listeyi beğen" on list_likes for insert
  with check (user_id = auth.uid() and can_see_list(list_id) and not owns_list(list_id));
create policy "beğeniyi geri al" on list_likes for delete using (user_id = auth.uid());

-- Öğe eklenip çıkınca listenin güncellenme zamanı değişsin (profilde en son düzenlenen üstte).
create or replace function touch_list() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update lists set updated_at = now() where id = coalesce(new.list_id, old.list_id);
  return null;
end; $$;
create trigger list_items_touch after insert or update or delete on list_items
  for each row execute function touch_list();

-- Liste özetleri: kapak için ilk 4 poster, öğe ve beğeni sayısı, benim beğenip beğenmediğim.
-- p_user verilirse o kullanıcının listeleri; p_list verilirse tek liste.
create or replace function list_summaries(p_user uuid default null, p_list uuid default null)
returns table (
  id uuid,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  title text,
  description text,
  is_public boolean,
  updated_at timestamptz,
  item_count integer,
  like_count integer,
  liked_by_me boolean,
  covers text[],
  types media_type[]
)
language sql
stable
security invoker
set search_path = public
as $$
  select l.id, l.user_id, p.username, p.display_name, p.avatar_url, l.title, l.description, l.is_public, l.updated_at,
         (select count(*)::int from list_items i where i.list_id = l.id),
         (select count(*)::int from list_likes k where k.list_id = l.id),
         exists (select 1 from list_likes k where k.list_id = l.id and k.user_id = auth.uid()),
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select m.poster_url, i.position from list_items i join media_items m on m.id = i.media_id
           where i.list_id = l.id and m.poster_url is not null order by i.position limit 4) c), '{}'),
         coalesce((select array_agg(distinct m.type) from list_items i join media_items m on m.id = i.media_id
           where i.list_id = l.id), '{}')
  from lists l
  join profiles p on p.id = l.user_id
  where (p_user is null or l.user_id = p_user)
    and (p_list is null or l.id = p_list)
  order by l.updated_at desc
  limit 100;
$$;
grant execute on function list_summaries(uuid, uuid) to authenticated;

-- Beğeni bildirimi
create or replace function on_list_like_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare l lists;
begin
  select * into l from lists where id = new.list_id;
  perform notify(l.user_id, new.user_id, 'like',
    display_name_of(new.user_id) || ' listeni beğendi', l.title, '/list/' || l.id);
  return new;
end; $$;
create trigger list_likes_notify after insert on list_likes for each row execute function on_list_like_notify();

-- Akış: liste olayları da gelsin (herkese açık, en az bir öğesi olan yeni listeler).
drop function if exists activity_feed(int, timestamptz);
create or replace function activity_feed(p_limit int default 30, p_before timestamptz default null)
returns table (
  kind text,
  at timestamptz,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  media_id uuid,
  media_type media_type,
  media_title text,
  poster_url text,
  status library_status,
  rating smallint,
  body text,
  has_spoiler boolean,
  list_id uuid,
  list_title text,
  list_count integer,
  list_covers text[]
)
language sql
stable
security invoker
set search_path = public
as $$
  with following as (
    select f.following_id as id
    from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
  ),
  items as (
    select 'library'::text as kind, l.updated_at as at, l.user_id, l.media_id, l.status, l.rating,
           null::text as body, null::boolean as has_spoiler, null::uuid as list_id
    from user_library l
    where l.user_id in (select id from following) and l.source = 'manual'
    union all
    select 'review', r.created_at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null
    from reviews r
    where r.user_id in (select id from following)
    union all
    -- Liste: kapak olarak ilk öğenin içeriği kullanılır.
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id
    from lists li
    where li.user_id in (select id from following) and li.is_public
      and exists (select 1 from list_items i where i.list_id = li.id)
  )
  select i.kind, i.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, i.status, i.rating, i.body, i.has_spoiler,
         i.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = i.list_id),
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = i.list_id and mm.poster_url is not null order by x.position limit 4) c), '{}')
  from items i
  join profiles p on p.id = i.user_id
  join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  where p_before is null or i.at < p_before
  order by i.at desc
  limit least(p_limit, 100);
$$;
grant execute on function activity_feed(int, timestamptz) to authenticated;
