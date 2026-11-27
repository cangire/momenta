-- Xbox (OpenXBL) bağlama: tek kullanımlık istekler ve kullanıcı başına OpenXBL anahtarı.
create table xbox_link_requests (
  nonce text primary key,
  user_id uuid not null references profiles on delete cascade,
  return_url text not null,
  created_at timestamptz not null default now()
);
alter table xbox_link_requests enable row level security;

-- Kullanıcının OpenXBL anahtarı: onun adına Xbox verisini okumaya yarar, gizlidir.
-- Politika yok: yalnızca service_role (Edge Function) erişir; hesap silinince zincirleme silinir.
create table xbox_tokens (
  user_id uuid primary key references profiles on delete cascade,
  app_key text not null,
  updated_at timestamptz not null default now()
);
alter table xbox_tokens enable row level security;
