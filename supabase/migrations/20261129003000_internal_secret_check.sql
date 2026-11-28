-- Gizli başlıkla send-push'a bir kez dokun: uçtan uca doğrulama (bekleyen bildirim yoksa hiçbir şey göndermez).
select net.http_post(
  url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
  body := '{}'::jsonb,
  headers := internal_headers()
);
