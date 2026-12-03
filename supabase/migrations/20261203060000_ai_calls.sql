-- Yapay zekâ maliyet takibi: her Claude çağrısı (sunucu fonksiyonları yazar). Yalnızca yönetici RPC'siyle okunur.
create table if not exists ai_calls (
  id bigserial primary key,
  at timestamptz not null default now(),
  fn text not null,
  model text not null,
  user_id uuid references profiles on delete set null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0
);
create index if not exists ai_calls_at on ai_calls (at desc);
alter table ai_calls enable row level security;

-- Günlük bütçe (USD); aşılınca yöneticilere günde bir bildirim.
insert into app_config (key, value) values ('ai_daily_budget_usd', '5'::jsonb) on conflict do nothing;

-- Yönetici: son N günün maliyeti, gün ve fonksiyon / model bazında.
create or replace function admin_ai_costs(p_days int default 30)
returns table (day date, fn text, model text, calls bigint, input_tokens bigint, output_tokens bigint, cost_usd numeric)
language sql stable security definer set search_path = public as $$
  select (c.at at time zone 'Europe/Istanbul')::date, c.fn, c.model, count(*), sum(c.input_tokens)::bigint,
         sum(c.output_tokens)::bigint, round(sum(c.cost_usd), 4)
  from ai_calls c
  where is_admin() and c.at > now() - make_interval(days => least(greatest(p_days, 1), 90))
  group by 1, 2, 3
  order by 1 desc, 7 desc;
$$;
revoke all on function admin_ai_costs(int) from public;
grant execute on function admin_ai_costs(int) to authenticated;

-- Yönetici: en çok maliyet yaratan kullanıcılar (kötüye kullanım tespiti).
create or replace function admin_ai_top_users(p_days int default 7)
returns table (username text, calls bigint, cost_usd numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(p.username, '—'), count(*), round(sum(c.cost_usd), 4)
  from ai_calls c left join profiles p on p.id = c.user_id
  where is_admin() and c.user_id is not null and c.at > now() - make_interval(days => least(greatest(p_days, 1), 90))
  group by 1 order by 3 desc limit 20;
$$;
revoke all on function admin_ai_top_users(int) from public;
grant execute on function admin_ai_top_users(int) to authenticated;

-- Saatlik: bugünkü maliyet bütçeyi aştıysa yöneticilere (günde bir kez) bildirim.
create or replace function ai_budget_check() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_budget numeric := coalesce((select value::text::numeric from app_config where key = 'ai_daily_budget_usd'), 5);
  v_spent numeric;
  a record;
begin
  if exists (select 1 from app_config where key = 'ai_budget_alerted' and value::text = to_jsonb(v_today::text)::text) then
    return;
  end if;
  select coalesce(sum(cost_usd), 0) into v_spent from ai_calls
  where (at at time zone 'Europe/Istanbul')::date = v_today;
  if v_spent <= v_budget then return; end if;
  for a in select user_id from admins loop
    perform notify(a.user_id, null, 'ai_budget', 'Yapay zekâ bütçesi aşıldı',
      'Bugünkü tahmini maliyet $' || round(v_spent, 2) || ' (bütçe $' || v_budget || ').', '/admin-usage');
  end loop;
  insert into app_config (key, value) values ('ai_budget_alerted', to_jsonb(v_today::text))
  on conflict (key) do update set value = excluded.value;
end; $$;
revoke all on function ai_budget_check() from public, anon, authenticated;

select cron.schedule('ai-budget-check', '5 * * * *', $$ select ai_budget_check(); $$);
-- 180 günden eski kayıtlar silinir.
select cron.schedule('ai-calls-cleanup', '30 3 * * *', $$ delete from ai_calls where at < now() - interval '180 days'; $$);
