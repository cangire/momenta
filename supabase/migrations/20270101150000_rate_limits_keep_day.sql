-- Günlük sınırların sayacı gün bitmeden siliniyordu: pencere 00.00'da (UTC) başlar, temizlik 2 saatten eskileri siler.
-- Böylece "günde 5" fiilen "saatte 5" oluyordu. En uzun pencere 1 gün: sayaçlar 2 gün durur.
select cron.schedule('rate-limits-cleanup', '15 * * * *',
  $$ delete from public.rate_limits where window_start < now() - interval '2 days'; $$);
