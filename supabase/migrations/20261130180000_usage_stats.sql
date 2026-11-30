-- Kişisel veri içermeyen kullanım ölçümü. Cihaz günde bir kez "açıldı" sayacını artırır (kimlik, cihaz no, IP yok;
-- yalnızca gün + platform + dil). Diğer metrikler var olan tablolardaki günlük sayımlardan hesaplanır.
create table usage_daily (
  day date not null default (now() at time zone 'utc')::date,
  platform text not null check (platform in ('ios', 'android', 'web')),
  locale text not null check (locale in ('tr', 'en')),
  opens integer not null default 0,
  primary key (day, platform, locale)
);
alter table usage_daily enable row level security;
-- Doğrudan okuma / yazma yok; yalnızca aşağıdaki fonksiyonlar.

create or replace function track_open(p_platform text, p_locale text) returns void
language sql security definer set search_path = public as $$
  insert into usage_daily (platform, locale, opens)
  values (case when p_platform in ('ios', 'android', 'web') then p_platform else 'web' end,
          case when p_locale = 'en' then 'en' else 'tr' end, 1)
  on conflict (day, platform, locale) do update set opens = usage_daily.opens + 1;
$$;
revoke execute on function track_open(text, text) from public;
grant execute on function track_open(text, text) to anon, authenticated;

-- Yönetici: son N günün özeti.
create or replace function usage_stats(p_days int default 14) returns table (
  day date, opens bigint, opens_ios bigint, opens_android bigint, opens_en bigint, signups bigint,
  library bigint, reviews bigint, memes bigint, creations bigint, lists bigint, messages bigint, follows bigint, likes bigint
) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'yetkisiz'; end if;
  return query
  with days as (
    select d::date as day from generate_series((now() at time zone 'utc')::date - (least(greatest(p_days, 1), 90) - 1),
                                               (now() at time zone 'utc')::date, interval '1 day') d
  )
  select d.day,
    coalesce((select sum(u.opens) from usage_daily u where u.day = d.day), 0)::bigint,
    coalesce((select sum(u.opens) from usage_daily u where u.day = d.day and u.platform = 'ios'), 0)::bigint,
    coalesce((select sum(u.opens) from usage_daily u where u.day = d.day and u.platform = 'android'), 0)::bigint,
    coalesce((select sum(u.opens) from usage_daily u where u.day = d.day and u.locale = 'en'), 0)::bigint,
    (select count(*) from profiles x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from user_library x where (x.updated_at at time zone 'utc')::date = d.day),
    (select count(*) from reviews x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from memes x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from creations x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from lists x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from chat_group_messages x where (x.created_at at time zone 'utc')::date = d.day)
      + (select count(*) from recommendation_messages x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from follows x where (x.created_at at time zone 'utc')::date = d.day),
    (select count(*) from meme_likes x where (x.created_at at time zone 'utc')::date = d.day)
      + (select count(*) from creation_likes x where (x.created_at at time zone 'utc')::date = d.day)
  from days d order by d.day desc;
end; $$;
revoke execute on function usage_stats(int) from public, anon;
grant execute on function usage_stats(int) to authenticated;
