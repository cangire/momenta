-- Eşzamanlı kopyalama istekleri aynı liste için tek kopya döndürür.
create or replace function copy_list(p_list uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  copy uuid;
begin
  if me is null or not can_see_list(p_list) or owns_list(p_list) then raise exception 'list_not_found'; end if;
  -- Kaynak liste üzerinde yazma kilidi al. İkinci istek kilit açılınca ilk kopyayı görür.
  -- Kilit beklerken kaynak silinmiş veya erişim izni değişmiş olabilir.
  perform 1 from lists where id = p_list for no key update;
  if not found or not can_see_list(p_list) or owns_list(p_list) then
    raise exception 'list_not_found';
  end if;
  select id into copy from lists where copied_from = p_list and user_id = me order by created_at, id limit 1;
  if copy is not null then return copy; end if;
  insert into lists (user_id, title, is_public, copied_from) select me, title, false, id from lists where id = p_list
  returning id into copy;
  perform set_config('momenta.copying_list', 'on', true);
  insert into list_items (list_id, media_id, position)
  select copy, media_id, row_number() over (order by position, added_at) - 1 from list_items where list_id = p_list;
  perform set_config('momenta.copying_list', '', true);
  return copy;
end; $$;
revoke execute on function copy_list(uuid) from public, anon;
grant execute on function copy_list(uuid) to authenticated;
