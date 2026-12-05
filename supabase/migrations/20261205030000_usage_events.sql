-- Kişisel veri içermeyen özellik kullanım sayaçları (usage_daily'nin devamı). Uygulama hangi ekranın / özelliğin kaç
-- kez kullanıldığını toplu olarak gönderir; sunucuda yalnızca gün + olay adı + platform başına bir sayı tutulur
-- (kimlik, cihaz no, IP yok).
create table usage_events_daily (
  day date not null default (now() at time zone 'utc')::date,
  event text not null check (event ~ '^[a-z0-9_:./()\[\]-]{1,80}$'),
  platform text not null check (platform in ('ios', 'android', 'web')),
  count integer not null default 0,
  primary key (day, event, platform)
);
alter table usage_events_daily enable row level security;
-- Doğrudan okuma / yazma yok; yalnızca aşağıdaki fonksiyonlar.

-- p_events: {"screen:search": 3, "action:menu.media": 1, …}. Geçersiz adlar atlanır; bir çağrıda en fazla 40 olay,
-- olay başına en fazla 100 sayılır; günde 300'den fazla farklı olay adı açılmaz (rastgele adlarla tabloyu şişirmeye karşı).
create or replace function track_events(p_platform text, p_events jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_platform text := case when p_platform in ('ios', 'android', 'web') then p_platform else 'web' end;
  v_day date := (now() at time zone 'utc')::date;
  r record;
  n int := 0;
begin
  if jsonb_typeof(p_events) <> 'object' then return; end if;
  for r in select key, value from jsonb_each(p_events) loop
    n := n + 1;
    exit when n > 40;
    continue when r.key !~ '^[a-z0-9_:./()\[\]-]{1,80}$' or jsonb_typeof(r.value) <> 'number';
    continue when not exists (select 1 from usage_events_daily u where u.day = v_day and u.event = r.key)
      and (select count(distinct u.event) from usage_events_daily u where u.day = v_day) >= 300;
    insert into usage_events_daily (day, event, platform, count)
    values (v_day, r.key, v_platform, least(greatest((r.value)::text::numeric::int, 0), 100))
    on conflict (day, event, platform) do update set count = usage_events_daily.count + excluded.count;
  end loop;
end; $$;
revoke execute on function track_events(text, jsonb) from public;
grant execute on function track_events(text, jsonb) to anon, authenticated;

-- Yönetici: son N günün olay toplamları (en çok kullanılan önce).
create or replace function usage_events(p_days int default 7) returns table (
  event text, total bigint, ios bigint, android bigint, web bigint
) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'yetkisiz'; end if;
  return query
  select u.event, sum(u.count)::bigint,
    coalesce(sum(u.count) filter (where u.platform = 'ios'), 0)::bigint,
    coalesce(sum(u.count) filter (where u.platform = 'android'), 0)::bigint,
    coalesce(sum(u.count) filter (where u.platform = 'web'), 0)::bigint
  from usage_events_daily u
  where u.day > (now() at time zone 'utc')::date - least(greatest(p_days, 1), 90)
  group by u.event
  order by 2 desc;
end; $$;
revoke execute on function usage_events(int) from public, anon;
grant execute on function usage_events(int) to authenticated;
