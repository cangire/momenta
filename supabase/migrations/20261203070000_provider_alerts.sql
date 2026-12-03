-- Veri sağlayıcısı erişim uyarısı: TMDB, IGDB, AniList, Comic Vine, Deezer, YouTube, iTunes, Open Library, ITAD,
-- OpenAlex 401 / 403 döndürürse (anahtar iptal edildi / izin kaldırıldı) sağlayıcı başına günde bir kayıt ve
-- yöneticilere bildirim. Sunucu fonksiyonları çağırır.
create table if not exists provider_alerts (
  provider text not null,
  day date not null default (now() at time zone 'Europe/Istanbul')::date,
  status int not null,
  at timestamptz not null default now(),
  primary key (provider, day)
);
alter table provider_alerts enable row level security;

create or replace function record_provider_failure(p_provider text, p_status int) returns void
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  insert into provider_alerts (provider, status) values (p_provider, p_status) on conflict do nothing;
  if not found then return; end if;
  for a in select user_id from admins loop
    perform notify(a.user_id, null, 'provider_alert', 'Veri kaynağı erişimi reddedildi: ' || p_provider,
      p_provider || ' ' || p_status || ' döndürdü. API anahtarı iptal edilmiş ya da kota / izin sorunu olabilir; '
      || 'ilgili özellik çalışmıyor olabilir.', '/admin-usage');
  end loop;
end; $$;
revoke all on function record_provider_failure(text, int) from public, anon, authenticated;

-- Yönetici: son 30 günün uyarıları.
create or replace function admin_provider_alerts()
returns table (provider text, day date, status int, at timestamptz)
language sql stable security definer set search_path = public as $$
  select provider, day, status, at from provider_alerts
  where is_admin() and day > (now() at time zone 'Europe/Istanbul')::date - 30
  order by at desc;
$$;
revoke all on function admin_provider_alerts() from public;
grant execute on function admin_provider_alerts() to authenticated;
