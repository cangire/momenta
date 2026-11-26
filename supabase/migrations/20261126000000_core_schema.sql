-- Momenta çekirdek şeması (Faz 1 temeli)

create type media_type as enum ('movie', 'tv', 'anime', 'game', 'book');
create type library_status as enum ('planned', 'in_progress', 'completed', 'dropped');

-- Kullanıcı profili (auth.users ile 1-1)
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text,
  avatar_url text,
  country text not null default 'TR',
  created_at timestamptz not null default now()
);

-- Birleşik katalog: dış API'lerden ihtiyaç oldukça önbelleğe alınır
create table media_items (
  id uuid primary key default gen_random_uuid(),
  type media_type not null,
  title text not null,
  original_title text,
  year int,
  poster_url text,
  genres text[] not null default '{}',
  metadata jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table external_ids (
  media_id uuid not null references media_items on delete cascade,
  source text not null,          -- tmdb | anilist | igdb | steam | openlibrary
  external_id text not null,
  primary key (source, external_id)
);
create index on external_ids (media_id);

-- Nerede izlenir / satın alınır
create table availability (
  media_id uuid not null references media_items on delete cascade,
  country text not null,
  provider text not null,
  kind text not null check (kind in ('stream', 'rent', 'buy', 'store', 'free')),
  price numeric(10, 2),
  currency text,
  url text,
  updated_at timestamptz not null default now(),
  primary key (media_id, country, provider, kind)
);

-- Kullanıcı kütüphanesi
create table user_library (
  user_id uuid not null references profiles on delete cascade,
  media_id uuid not null references media_items on delete cascade,
  status library_status not null,
  rating smallint check (rating between 1 and 10),
  source text not null default 'manual',  -- manual | steam | ...
  playtime_minutes int,
  updated_at timestamptz not null default now(),
  primary key (user_id, media_id)
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  media_id uuid not null references media_items on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  has_spoiler boolean not null default false,
  created_at timestamptz not null default now()
);
create index on reviews (media_id, created_at desc);

create table follows (
  follower_id uuid not null references profiles on delete cascade,
  following_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table recommendations (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references profiles on delete cascade,
  to_user uuid not null references profiles on delete cascade,
  media_id uuid not null references media_items on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

create table linked_accounts (
  user_id uuid not null references profiles on delete cascade,
  platform text not null,         -- steam | ...
  external_user_id text not null,
  last_synced_at timestamptz,
  primary key (user_id, platform)
);

-- Satır düzeyi güvenlik (RLS)
alter table profiles enable row level security;
alter table media_items enable row level security;
alter table external_ids enable row level security;
alter table availability enable row level security;
alter table user_library enable row level security;
alter table reviews enable row level security;
alter table follows enable row level security;
alter table recommendations enable row level security;
alter table linked_accounts enable row level security;

-- Herkese açık okuma
create policy "profiles okunabilir" on profiles for select using (true);
create policy "katalog okunabilir" on media_items for select using (true);
create policy "external_ids okunabilir" on external_ids for select using (true);
create policy "availability okunabilir" on availability for select using (true);
create policy "kütüphaneler okunabilir" on user_library for select using (true);
create policy "yorumlar okunabilir" on reviews for select using (true);
create policy "takipler okunabilir" on follows for select using (true);

-- Sahibi yazar
create policy "kendi profilini düzenle" on profiles for all
  using (auth.uid() = id) with check (auth.uid() = id);
create policy "kendi kütüphaneni düzenle" on user_library for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "kendi yorumunu yönet" on reviews for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "kendi takiplerini yönet" on follows for all
  using (auth.uid() = follower_id) with check (auth.uid() = follower_id);
create policy "önerileri gör" on recommendations for select
  using (auth.uid() in (from_user, to_user));
create policy "öneri gönder" on recommendations for insert
  with check (auth.uid() = from_user);
create policy "kendi bağlı hesapların" on linked_accounts for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- Katalog yazımı yalnızca service_role (worker / edge function) ile yapılır.
