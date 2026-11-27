-- "Bunlar ilgini çekebilir": kişiye özel öneriler birkaç saat önbellekte tutulur.
-- Yalnızca sunucu (service_role) erişir; uygulama suggestions fonksiyonunu çağırır.
create table suggestion_cache (
  user_id uuid primary key references profiles on delete cascade,
  seed_key text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table suggestion_cache enable row level security;
