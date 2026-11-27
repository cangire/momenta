-- Faz 2 — sosyal: engelleme, şikayet, öneri kutusu ve aktivite akışı.

-- Engelleme: engellenen kişi seni takip edemez, sana öneri gönderemez; birbirinizin içeriği gizlenir.
create table blocks (
  blocker_id uuid not null references profiles on delete cascade,
  blocked_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table blocks enable row level security;
create policy "kendi engellerini gör" on blocks for select using (auth.uid() = blocker_id);
create policy "engelle" on blocks for insert with check (auth.uid() = blocker_id);
create policy "engeli kaldır" on blocks for delete using (auth.uid() = blocker_id);

-- İki kullanıcıdan biri diğerini engellediyse true (RLS ve akışta kullanılır).
create or replace function is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Engellenince takipler iki yönde de düşer.
create or replace function drop_follows_on_block()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from follows
  where (follower_id = new.blocker_id and following_id = new.blocked_id)
     or (follower_id = new.blocked_id and following_id = new.blocker_id);
  return new;
end;
$$;
create trigger blocks_drop_follows after insert on blocks for each row execute function drop_follows_on_block();

-- Takip: engelli ilişkide takip edilemez.
drop policy "kendi takiplerini yönet" on follows;
create policy "takip et" on follows for insert
  with check (auth.uid() = follower_id and not is_blocked_between(follower_id, following_id));
create policy "takibi bırak" on follows for delete using (auth.uid() = follower_id);

-- Şikayet: yalnızca eklenir; moderasyon panelden (service_role) okunur.
create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references profiles on delete cascade,
  target_type text not null check (target_type in ('user', 'review')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table reports enable row level security;
create policy "şikayet et" on reports for insert with check (auth.uid() = reporter_id);

-- Öneriler: okundu bilgisi, alıcı okuyabilir/silebilir; engelli ilişkide gönderilemez.
alter table recommendations add column read_at timestamptz;
create index on recommendations (to_user, created_at desc);
drop policy "öneri gönder" on recommendations;
create policy "öneri gönder" on recommendations for insert
  with check (auth.uid() = from_user and from_user <> to_user and not is_blocked_between(from_user, to_user));
create policy "öneriyi okundu yap" on recommendations for update using (auth.uid() = to_user) with check (auth.uid() = to_user);
create policy "öneriyi sil" on recommendations for delete using (auth.uid() = to_user);

-- Aktivite akışı: takip ettiklerinin elle yaptığı kütüphane değişiklikleri ve yorumları (Steam/Xbox toplu
-- içe aktarmaları akışı doldurmasın diye hariç), engelli ilişkiler hariç, en yeni önce.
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
  has_spoiler boolean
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
           null::text as body, null::boolean as has_spoiler
    from user_library l
    where l.user_id in (select id from following) and l.source = 'manual'
    union all
    select 'review', r.created_at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler
    from reviews r
    where r.user_id in (select id from following)
  )
  select i.kind, i.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, i.status, i.rating, i.body, i.has_spoiler
  from items i
  join profiles p on p.id = i.user_id
  join media_items m on m.id = i.media_id
  where p_before is null or i.at < p_before
  order by i.at desc
  limit least(p_limit, 100);
$$;
grant execute on function activity_feed(int, timestamptz) to authenticated;

-- Takipçi / takip sayıları (profil sayfası).
create or replace function follow_counts(p_user_id uuid)
returns table (followers bigint, following bigint)
language sql
stable
set search_path = public
as $$
  select (select count(*) from follows where following_id = p_user_id),
         (select count(*) from follows where follower_id = p_user_id);
$$;
grant execute on function follow_counts(uuid) to anon, authenticated;
