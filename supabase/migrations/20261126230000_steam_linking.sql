-- Steam hesabı bağlama: OpenID akışında hangi kullanıcının bağlandığını taşıyan tek kullanımlık istekler.
create table steam_link_requests (
  nonce text primary key,
  user_id uuid not null references profiles on delete cascade,
  return_url text not null,
  created_at timestamptz not null default now()
);
alter table steam_link_requests enable row level security;
-- Politika yok: yalnızca service_role (Edge Function) erişir.

-- Bir Steam hesabı yalnızca bir Momenta hesabına bağlanabilir.
alter table linked_accounts
  add constraint linked_accounts_platform_external_unique unique (platform, external_user_id),
  add column display_name text,
  add column avatar_url text,
  add column item_count int;

-- Steam'den gelen ek bilgiler (son iki haftada oynama) için.
alter table user_library add column playtime_2weeks_minutes int;
