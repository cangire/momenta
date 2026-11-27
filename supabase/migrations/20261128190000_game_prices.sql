-- Steam indirim takibi: istek listesi / sıradaki oyunların Türkiye fiyatları her sabah kontrol edilir.
-- Yeni indirim ya da fiyat düşüşünde, oyunu bekleyen ve sahip olmayanlara bildirim; ana sayfada "indirimde" rafı.
create table game_prices (
  media_id uuid primary key references media_items on delete cascade,
  steam_appid int not null,
  currency text not null,
  initial_cents int not null,
  final_cents int not null,
  discount_percent int not null default 0,
  lowest_cents int not null,
  updated_at timestamptz not null default now()
);
alter table game_prices enable row level security;
create policy "fiyatları gör" on game_prices for select to authenticated using (true);

-- İstek listemde / sıramda olup sahip olmadığım, şu an indirimdeki oyunlar.
create or replace function my_deals()
returns table (
  media_id uuid,
  title text,
  poster_url text,
  currency text,
  initial_cents int,
  final_cents int,
  discount_percent int,
  lowest_cents int
)
language sql
stable
security invoker
set search_path = public
as $$
  select m.id, m.title, m.poster_url, p.currency, p.initial_cents, p.final_cents, p.discount_percent, p.lowest_cents
  from user_library l
  join game_prices p on p.media_id = l.media_id
  join media_items m on m.id = l.media_id
  where l.user_id = auth.uid() and l.status = 'planned' and not l.owned and p.discount_percent > 0
  order by p.discount_percent desc, m.title
  limit 40;
$$;
grant execute on function my_deals() to authenticated;

-- Her sabah 06:00 UTC (09:00 TR) — Steam günlük indirimleri genelde gece yenilenir.
select cron.schedule(
  'price-watch',
  '0 6 * * *',
  $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/price-watch',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
