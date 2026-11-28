-- Düzeltme: lists ↔ list_shares kuralları birbirine başvurunca sonsuz döngü ("infinite recursion detected in
-- policy") oluşuyor ve listeler hiç görünmüyordu. Kontroller kuralları atlayan (security definer) fonksiyonlarla.

create or replace function list_shared_with_me(p_list uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from list_shares where list_id = p_list and user_id = auth.uid());
$$;

drop policy "listeleri gör" on lists;
create policy "listeleri gör" on lists for select
  using (user_id = auth.uid()
    or (is_public and not is_blocked_between(auth.uid(), user_id))
    or list_shared_with_me(id));

drop policy "paylaşımı gör" on list_shares;
drop policy "paylaşımı kaldır" on list_shares;
create policy "paylaşımı gör" on list_shares for select using (user_id = auth.uid() or owns_list(list_id));
create policy "paylaşımı kaldır" on list_shares for delete using (user_id = auth.uid() or owns_list(list_id));
