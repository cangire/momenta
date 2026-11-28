-- Var olan açık kullanıcı şikâyetini yapay zekâ incelemesinden geçir (kullanıcı şikâyetlerinde otomatik işlem yok).
select net.http_post(
  url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/moderate-report',
  body := jsonb_build_object('reportId', '3f9d0fe5-2dfe-4ae9-b320-e159c4786be2'),
  headers := internal_headers(),
  timeout_milliseconds := 60000
);
