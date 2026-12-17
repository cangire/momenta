-- Takvim bildirimleri ("Bugün: 3. sezon 7. bölüm", çıkışlar, yeni videolar) sabah 07:00 yerine akşam 19:00'da
-- (Türkiye, UTC+3): sabah herkes işe / okula giderken değil, izlemeye oturacağı saatte gelsin.
-- İş aynı gün içinde çalıştığı için "bugün" hesabı (todayTr) değişmez.
select cron.schedule('release-calendar', '0 16 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/release-calendar',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
