-- Kullanıcı başına istek sınırı (sabit pencere). Sunucu fonksiyonları dış API'lere (TMDB, IGDB, Deezer,
-- iTunes, Anthropic) gitmeden önce çağırır; otomatik istek yağmurunda kotalar tükenmesin.
create table rate_limits (
  user_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (user_id, bucket, window_start)
);
alter table rate_limits enable row level security;

create or replace function hit_rate_limit(p_user uuid, p_bucket text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into rate_limits (user_id, bucket, window_start, count) values (p_user, p_bucket, w, 1)
  on conflict (user_id, bucket, window_start) do update set count = rate_limits.count + 1
  returning count into n;
  return n <= p_limit;
end; $$;
revoke all on function hit_rate_limit(uuid, text, int, int) from public, anon, authenticated;

select cron.schedule('rate-limits-cleanup', '15 * * * *',
  $$ delete from rate_limits where window_start < now() - interval '2 hours'; $$);
