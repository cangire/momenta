-- Takvim artık sıradaki bölümü değil önümüzdeki 90 günün bütün bölümlerini tutuyor: diziler ve animeler
-- hemen yeniden taransın (gece işini beklemeden).
delete from media_event_checks
where media_id in (select id from media_items where type in ('tv', 'anime'));

select net.http_post(
  url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/release-calendar',
  body := '{}'::jsonb,
  headers := internal_headers(),
  timeout_milliseconds := 120000
);
