-- Yapay zekâ asistanı kullanım sınırı: kullanıcı başına günlük istek sayısı.
create table ai_usage (
  user_id uuid not null references profiles on delete cascade,
  day date not null default (now() at time zone 'Europe/Istanbul')::date,
  count int not null default 0,
  primary key (user_id, day)
);
alter table ai_usage enable row level security;
create policy "kendi kullanımını gör" on ai_usage for select using (user_id = auth.uid());

-- Bugünkü sayacı bir artırır; sınır aşılmışsa artırmadan false döner. Yalnızca sunucu çağırır.
create or replace function bump_ai_usage(p_user uuid, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare today date := (now() at time zone 'Europe/Istanbul')::date; n int;
begin
  insert into ai_usage (user_id, day, count) values (p_user, today, 0) on conflict do nothing;
  update ai_usage set count = count + 1
  where user_id = p_user and day = today and count < p_limit
  returning count into n;
  return n is not null;
end; $$;
revoke all on function bump_ai_usage(uuid, int) from public, anon, authenticated;
