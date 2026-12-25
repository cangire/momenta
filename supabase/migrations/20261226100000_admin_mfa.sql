-- Yönetici hesabına iki adımlı giriş. Bütün yönetici kuralları ve fonksiyonları is_admin()'e bakar; bu yüzden tek
-- değişiklik yeter: doğrulama uygulaması kurmuş yönetici, o oturumda kodu girmeden (aal2) yönetici sayılmaz.
-- Henüz kurmamış yönetici eskisi gibi çalışır (kimse dışarıda kalmaz).
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
     and (
       coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
       or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
     );
$$;

-- Uygulama hangi ekranı göstereceğini bilsin: none (yönetici değil), setup (ikinci adım kurulmamış),
-- code (bu oturumda kod girilmemiş), ok.
create or replace function admin_access() returns text
language sql stable security definer set search_path = public as $$
  select case
    when not exists (select 1 from admins where user_id = auth.uid()) then 'none'
    when not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then 'setup'
    when is_admin() then 'ok'
    else 'code'
  end;
$$;
revoke all on function admin_access() from public, anon;
grant execute on function admin_access() to authenticated;
