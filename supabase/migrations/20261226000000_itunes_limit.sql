-- Sağlayıcı uyarıları: 429 (istek sınırı) "erişim reddedildi" diye değil sınır diye bildirilir; aynı gün kaç kez
-- yaşandığı sayılır (hits). Bildirim yine sağlayıcı başına günde bir. iTunes sınırı aşınca 403 döner; sunucu bunu
-- 429 olarak kaydeder.
alter table provider_alerts add column if not exists hits int not null default 1;

create or replace function record_provider_failure(p_provider text, p_status int) returns void
language plpgsql security definer set search_path = public as $$
declare
  a record;
  n int;
begin
  insert into provider_alerts as pa (provider, status) values (p_provider, p_status)
  on conflict (provider, day) do update set hits = pa.hits + 1, at = now()
  returning hits into n;
  if n > 1 then return; end if;
  for a in select user_id from admins loop
    if p_status = 429 then
      perform notify(a.user_id, null, 'provider_alert', 'İstek sınırına takıldı: ' || p_provider,
        'Kısa süreliğine ara verildi, kendiliğinden düzelir. Sık tekrarlanıyorsa istekler azaltılmalı.',
        '/admin-usage');
    else
      perform notify(a.user_id, null, 'provider_alert', 'Veri kaynağı erişimi reddedildi: ' || p_provider,
        p_provider || ' ' || p_status || ' döndürdü. API anahtarı iptal edilmiş ya da kota / izin sorunu olabilir; '
        || 'ilgili özellik çalışmıyor olabilir.', '/admin-usage');
    end if;
  end loop;
end; $$;
revoke all on function record_provider_failure(text, int) from public, anon, authenticated;

-- iTunes arama önbelleği (en uzun ömrü 24 saat; iTunes yanıt vermezse yedek) bir haftadan sonra silinir.
select cron.schedule('itunes-search-cache', '40 3 * * *', $$
  delete from home_cache
  where updated_at < now() - interval '7 days'
    and (key like 'am\_%' or key like 'it\_podcast:%' or key like 'it\_audiobook:%' or key like 'comic\_search%')
$$);
