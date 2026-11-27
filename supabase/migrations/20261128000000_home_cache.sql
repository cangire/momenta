-- Ana sayfa vitrini: dış API'lerden toplanan listeler birkaç saatte bir tazelenir.
create table home_cache (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table home_cache enable row level security;
-- Politika yok: yalnızca service_role (home Edge Function) okur/yazar.
