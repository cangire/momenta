-- Üyelikler (mağaza içi abonelik, RevenueCat): "creator" (Sizden gelenler'de paylaşım) ve "supporter" (destekçi rozeti).
-- Doğru kaynak sunucu: RevenueCat webhook'u bu tabloyu günceller; uygulama yalnızca okur.

create table memberships (
  user_id uuid primary key references profiles on delete cascade,
  creator_until timestamptz,
  supporter_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table memberships enable row level security;
create policy "kendi üyeliğini gör" on memberships for select using (auth.uid() = user_id);
revoke insert, update, delete on memberships from authenticated, anon;

-- Destekçi rozeti herkese görünür (profil satırında).
alter table profiles add column is_supporter boolean not null default false;
-- Kullanıcı kendi rozetini açamasın: uygulamadan gelen güncellemelerde bu sütun değişmez
-- (yalnızca webhook / zamanlanmış iş, yani sunucu değiştirir).
create or replace function protect_supporter_flag() returns trigger
language plpgsql as $$
begin
  if new.is_supporter is distinct from old.is_supporter and coalesce(auth.role(), '') in ('authenticated', 'anon') then
    new.is_supporter := old.is_supporter;
  end if;
  return new;
end; $$;
create trigger profiles_protect_supporter before update on profiles
  for each row execute function protect_supporter_flag();

-- Webhook olayları bir kez işlensin (RevenueCat aynı olayı tekrar gönderebilir).
create table revenuecat_events (
  id text primary key,
  received_at timestamptz not null default now()
);
alter table revenuecat_events enable row level security;

-- Uygulama ayarları (ör. üretici ücretini açıp kapatmak; mağaza ürünleri hazır olunca true yapılır).
create table app_config (
  key text primary key,
  value jsonb not null
);
alter table app_config enable row level security;
create policy "ayarlar okunur" on app_config for select to authenticated using (true);
insert into app_config (key, value) values ('creator_paywall', 'false'::jsonb) on conflict do nothing;

create or replace function is_creator(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select value::text::boolean from app_config where key = 'creator_paywall'), false)
      or exists (select 1 from memberships where user_id = p_user and creator_until > now());
$$;
revoke execute on function is_creator(uuid) from public, anon, authenticated;
grant execute on function is_creator(uuid) to service_role;

-- Süresi biten destekçi rozetleri her saat kapansın (webhook gecikse bile).
select cron.schedule('supporter-expiry', '15 * * * *', $$
  update profiles p set is_supporter = false
  where p.is_supporter and not exists (
    select 1 from memberships m where m.user_id = p.id and m.supporter_until > now());
$$);
