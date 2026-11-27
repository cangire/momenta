-- "Platforma geldi" uyarısı: izleyeceğim listelerindeki içeriklerin Türkiye platformları her sabah kontrol edilir;
-- yeni bir abonelik / ücretsiz platform eklenince bildirim gider. İlk kontrol yalnızca mevcut durumu kaydeder.
create table availability_checks (
  media_id uuid primary key references media_items on delete cascade,
  providers text[] not null default '{}',
  checked_at timestamptz not null default now()
);
alter table availability_checks enable row level security;

-- Her sabah 05:00 UTC (08:00 TR).
select cron.schedule(
  'availability-watch',
  '0 5 * * *',
  $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/availability-watch',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
