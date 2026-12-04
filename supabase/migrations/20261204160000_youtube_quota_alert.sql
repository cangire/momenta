-- YouTube Data API günlük kota sayacı: sunucu fonksiyonları her istekte harcanan birimi ekler (arama 100, diğerleri 1).
-- Kota Pasifik saatiyle gece yarısı sıfırlanır; gün de öyle sayılır. Günlük kullanım kotanın %50'sini ve %80'ini
-- geçince yöneticilere birer kez bildirim gider (kota artışı başvurusu zamanı: docs/later.md). Kota dolunca YouTube
-- 403 döner; o zaman ayrıca provider_alerts uyarısı gelir.
create table if not exists youtube_quota_usage (
  day date primary key,
  units int not null default 0,
  warned int not null default 0
);
alter table youtube_quota_usage enable row level security;

create or replace function add_youtube_units(p_units int, p_quota int default 10000) returns void
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'America/Los_Angeles')::date;
  u int;
  w int;
  lvl int;
  a record;
begin
  insert into youtube_quota_usage (day, units) values (d, p_units)
  on conflict (day) do update set units = youtube_quota_usage.units + excluded.units
  returning units, warned into u, w;
  lvl := case when u >= p_quota * 0.8 then 80 when u >= p_quota * 0.5 then 50 else 0 end;
  if lvl <= w then return; end if;
  update youtube_quota_usage set warned = lvl where day = d and warned < lvl;
  if not found then return; end if;
  for a in select user_id from admins loop
    perform notify(a.user_id, null, 'provider_alert', 'YouTube kotasının %' || lvl
      || case lvl when 50 then '''si' else '''i' end || ' kullanıldı',
      'Bugün ' || u || ' / ' || p_quota || ' birim harcandı. Kota dolarsa YouTube arama ve kesitler çalışmaz; '
      || 'kota artışı başvurusunun zamanı gelmiş olabilir (docs/youtube-quota-request.md).', '/admin-usage');
  end loop;
end; $$;
revoke all on function add_youtube_units(int, int) from public, anon, authenticated;
