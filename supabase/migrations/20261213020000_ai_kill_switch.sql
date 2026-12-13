-- Yapay zekâ sert limit / acil durdurma: bütçe aşımı yalnızca bildirim gönderiyordu; harcama kontrolden çıkarsa
-- isteğe bağlı özellikleri (asistan, meme-ai, creator-ai, öneriler) durdurur. Güvenlik özellikleri (moderasyon,
-- spoiler kontrolü) etkilenmez: sunucu fonksiyonları yalnızca kendi isteğe bağlı çağrılarından önce ai_allowed() sorar.
insert into app_config (key, value) values ('ai_daily_hard_limit_usd', '15'::jsonb) on conflict do nothing;
insert into app_config (key, value) values ('ai_paused', 'false'::jsonb) on conflict do nothing;

-- Sunucu fonksiyonları (service_role): yapay zekâ çağrılabilir mi? Elle durdurulduysa ya da bugünkü
-- (Europe/Istanbul) maliyet sert limiti aştıysa false.
create or replace function ai_allowed() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_paused boolean := coalesce((select value::text = 'true' from app_config where key = 'ai_paused'), false);
  v_limit numeric := coalesce((select value::text::numeric from app_config where key = 'ai_daily_hard_limit_usd'), 15);
  v_spent numeric;
begin
  if v_paused then return false; end if;
  select coalesce(sum(cost_usd), 0) into v_spent from ai_calls
  where at >= (date_trunc('day', now() at time zone 'Europe/Istanbul')) at time zone 'Europe/Istanbul';
  return v_spent <= v_limit;
end; $$;
revoke all on function ai_allowed() from public, anon, authenticated;
grant execute on function ai_allowed() to service_role;

-- Yönetici: durum (durdurulmuş mu, bugünkü harcama, bütçe, sert limit).
create or replace function admin_ai_status()
returns table (paused boolean, spent_today numeric, budget numeric, hard_limit numeric)
language sql stable security definer set search_path = public as $$
  select
    coalesce((select value::text = 'true' from app_config where key = 'ai_paused'), false),
    coalesce((select sum(cost_usd) from ai_calls
              where at >= (date_trunc('day', now() at time zone 'Europe/Istanbul')) at time zone 'Europe/Istanbul'), 0),
    coalesce((select value::text::numeric from app_config where key = 'ai_daily_budget_usd'), 5),
    coalesce((select value::text::numeric from app_config where key = 'ai_daily_hard_limit_usd'), 15)
  where is_admin();
$$;
revoke all on function admin_ai_status() from public, anon;
grant execute on function admin_ai_status() to authenticated;

-- Yönetici: yapay zekâyı durdur / yeniden başlat.
create or replace function admin_set_ai_paused(p_paused boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  insert into app_config (key, value) values ('ai_paused', to_jsonb(coalesce(p_paused, false)))
  on conflict (key) do update set value = excluded.value;
end; $$;
revoke all on function admin_set_ai_paused(boolean) from public, anon;
grant execute on function admin_set_ai_paused(boolean) to authenticated;

-- Saatlik: bütçe aşıldıysa yöneticilere günde bir bildirim (eskisi gibi); sert limit aşıldıysa ayrıca günde bir bildirim.
create or replace function ai_budget_check() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_budget numeric := coalesce((select value::text::numeric from app_config where key = 'ai_daily_budget_usd'), 5);
  v_limit numeric := coalesce((select value::text::numeric from app_config where key = 'ai_daily_hard_limit_usd'), 15);
  v_spent numeric;
  a record;
begin
  select coalesce(sum(cost_usd), 0) into v_spent from ai_calls
  where (at at time zone 'Europe/Istanbul')::date = v_today;

  if v_spent > v_budget
     and not exists (select 1 from app_config where key = 'ai_budget_alerted' and value::text = to_jsonb(v_today::text)::text) then
    for a in select user_id from admins loop
      perform notify(a.user_id, null, 'ai_budget', 'Yapay zekâ bütçesi aşıldı',
        'Bugünkü tahmini maliyet $' || round(v_spent, 2) || ' (bütçe $' || v_budget || ').', '/admin-usage');
    end loop;
    insert into app_config (key, value) values ('ai_budget_alerted', to_jsonb(v_today::text))
    on conflict (key) do update set value = excluded.value;
  end if;

  if v_spent > v_limit
     and not exists (select 1 from app_config where key = 'ai_hard_limit_alerted' and value::text = to_jsonb(v_today::text)::text) then
    for a in select user_id from admins loop
      perform notify(a.user_id, null, 'ai_budget', 'Yapay zekâ özellikleri durduruldu',
        'Bugünkü tahmini maliyet $' || round(v_spent, 2) || ' sert limiti ($' || v_limit || ') aştı; isteğe bağlı yapay zekâ özellikleri kapatıldı.', '/admin-usage');
    end loop;
    insert into app_config (key, value) values ('ai_hard_limit_alerted', to_jsonb(v_today::text))
    on conflict (key) do update set value = excluded.value;
  end if;
end; $$;
revoke all on function ai_budget_check() from public, anon, authenticated;
