-- Yaş doğrulaması (13 yaş sınırı). Apple Declared Age Range / Google Play Age Signals ya da (desteklenmeyen
-- cihazlarda) kullanıcının beyan ettiği doğum yılı. Yalnızca yaş aralığı tutulur: doğum tarihi saklanmaz.
-- profiles herkese açık okunduğu için ayrı, yalnızca sahibinin okuyabildiği tablo.
create table if not exists age_checks (
  user_id uuid primary key references profiles on delete cascade,
  band text not null check (band in ('13+', 'under13')),
  source text not null check (source in ('apple', 'google', 'self')),
  checked_at timestamptz not null default now()
);
alter table age_checks enable row level security;
create policy "kendi yaş kaydını oku" on age_checks for select using (user_id = auth.uid());

-- Yazma yalnızca bu fonksiyonla: 13 yaş altı kaydı istemciden geri alınamaz (destek / yönetici değiştirir).
create or replace function set_age_band(p_band text, p_source text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_old text;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_band not in ('13+', 'under13') or p_source not in ('apple', 'google', 'self') then
    raise exception 'invalid age band';
  end if;
  select band into v_old from age_checks where user_id = v_uid;
  if v_old = 'under13' and p_band <> 'under13' then
    return v_old;
  end if;
  insert into age_checks (user_id, band, source) values (v_uid, p_band, p_source)
  on conflict (user_id) do update set band = excluded.band, source = excluded.source, checked_at = now();
  return p_band;
end;
$$;
revoke all on function set_age_band(text, text) from public;
grant execute on function set_age_band(text, text) to authenticated;

-- 13 yaş altı hesaplar sosyal içerik oluşturamaz (uygulama zaten kapatıyor; bu sunucu tarafı güvence).
create or replace function block_under13()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and exists (select 1 from age_checks where user_id = auth.uid() and band = 'under13') then
    raise exception 'under13' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'reviews', 'review_replies', 'comments', 'memes', 'follows', 'chat_group_messages',
    'recommendations', 'recommendation_messages', 'creations', 'lists'
  ] loop
    execute format('drop trigger if exists block_under13 on %I', t);
    execute format('create trigger block_under13 before insert on %I for each row execute function block_under13()', t);
  end loop;
end;
$$;
