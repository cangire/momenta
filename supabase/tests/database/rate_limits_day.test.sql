begin;
select plan(3);

insert into rate_limits (user_id, bucket, window_start, count) values
  ('00000000-0000-0000-0000-0000000b2e01', 'gunluk', date_trunc('day', now()), 5),
  ('00000000-0000-0000-0000-0000000b2e01', 'gunluk', now() - interval '23 hours', 5),
  ('00000000-0000-0000-0000-0000000b2e01', 'eski', now() - interval '3 days', 5);

select is((select count(*)::int from cron.job where jobname = 'rate-limits-cleanup'), 1, 'temizlik işi tek');
do $$ begin execute (select command from cron.job where jobname = 'rate-limits-cleanup'); end $$;
select is((select count(*)::int from rate_limits where user_id = '00000000-0000-0000-0000-0000000b2e01' and bucket = 'gunluk'),
  2, 'günlük sınırın sayacı gün bitmeden silinmez');
select is((select count(*)::int from rate_limits where user_id = '00000000-0000-0000-0000-0000000b2e01' and bucket = 'eski'),
  0, 'eski sayaç silinir');

select * from finish();
rollback;
