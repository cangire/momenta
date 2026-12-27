-- Satın almalar açık mı (abonelik ve ücretli öne çıkarma). Kapalıyken uygulama satışı göstermez; ürünler mağazada
-- onaylı kalır, sonra yeni sürüm çıkarmadan yeniden açılır. Var olan üyeliklere dokunmaz. Başlangıç: açık (mağaza
-- incelemesi sürerken ekranlar değişmesin).
insert into app_config (key, value) values ('payments_open', 'true'::jsonb) on conflict do nothing;

create or replace function admin_set_payments_open(p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if p_open is null then raise exception 'p_open gerekli'; end if;
  insert into app_config (key, value) values ('payments_open', to_jsonb(p_open))
  on conflict (key) do update set value = excluded.value;
end; $$;
revoke all on function admin_set_payments_open(boolean) from public, anon;
grant execute on function admin_set_payments_open(boolean) to authenticated;
