-- Grup sohbetinde "görüldü": üyelerin son okuma zamanları. Okundu bilgisini kapatan üyeler listede yer almaz;
-- kendisi kapattıysa başkalarınınkini de göremez (birebir sohbetle aynı kural).
create or replace function group_seen(p_group uuid) returns table (user_id uuid, last_read_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.last_read_at
  from chat_group_members m join profiles p on p.id = m.user_id
  where m.group_id = p_group
    and m.user_id <> auth.uid()
    and m.last_read_at is not null
    and not coalesce(p.hide_read_receipts, false)
    and exists (select 1 from chat_group_members me where me.group_id = p_group and me.user_id = auth.uid())
    and not coalesce((select hide_read_receipts from profiles where id = auth.uid()), false);
$$;
revoke execute on function group_seen(uuid) from public, anon;
grant execute on function group_seen(uuid) to authenticated;
