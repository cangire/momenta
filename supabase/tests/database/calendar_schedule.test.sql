-- Takvim bildirimleri akşam 19:00 TR'de (20261221090000_calendar_evening): iş tek kez ve 16:00 UTC'de çalışır.
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select is(
  (select count(*)::int from cron.job where jobname = 'release-calendar'),
  1,
  'release-calendar işi tek kez kayıtlı'
);
select is(
  (select schedule from cron.job where jobname = 'release-calendar'),
  '0 16 * * *',
  'release-calendar 16:00 UTC = 19:00 Türkiye'
);

select * from finish();
rollback;
