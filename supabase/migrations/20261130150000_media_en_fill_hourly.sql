-- media-en-fill eski içerikleri bitirince (bir turda doldurulacak içerik kalmayınca) kendini saatte bire alır; yeni
-- eklenen içerikler en geç bir saat içinde İngilizce katmanı alır.
create or replace function set_media_en_fill_schedule(p_schedule text) returns void
language plpgsql security definer set search_path = public, cron as $$
declare j bigint;
begin
  if p_schedule not in ('*/10 * * * *', '0 * * * *') then raise exception 'Geçersiz zamanlama'; end if;
  select jobid into j from cron.job where jobname = 'media-en-fill';
  if j is not null then
    perform cron.alter_job(j, schedule := p_schedule);
  end if;
end; $$;
revoke execute on function set_media_en_fill_schedule(text) from public, anon, authenticated;
grant execute on function set_media_en_fill_schedule(text) to service_role;
