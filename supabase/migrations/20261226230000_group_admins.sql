-- Grup yöneticiliği. Kurucu yönetici atar ve alır, grubu dağıtır. Kurucu herkesi, yönetici yalnızca üyeleri gruptan
-- çıkarabilir ve mesajlarını silebilir (yöneticiler birbirine ve kurucuya dokunamaz).

alter table chat_group_members drop constraint chat_group_members_role_check;
alter table chat_group_members add constraint chat_group_members_role_check check (role in ('owner', 'admin', 'member'));

-- Oturumdaki kişi bu gruptaki şu kişiyi yönetebilir mi? Gruptan ayrılmış kişi üye sayılır (eski mesajı silinebilsin).
create or replace function can_moderate_group(p_group uuid, p_target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_target <> auth.uid() and exists (
    select 1 from chat_group_members me
    where me.group_id = p_group and me.user_id = auth.uid()
      and (me.role = 'owner' or (me.role = 'admin' and not exists (
        select 1 from chat_group_members x
        where x.group_id = p_group and x.user_id = p_target and x.role in ('owner', 'admin')))));
$$;
revoke execute on function can_moderate_group(uuid, uuid) from public, anon;
grant execute on function can_moderate_group(uuid, uuid) to authenticated;

drop policy "gruptan çık" on chat_group_members;
create policy "gruptan çık" on chat_group_members for delete
  using (user_id = auth.uid() or can_moderate_group(group_id, user_id));

create or replace function set_group_admin(p_group uuid, p_user uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g text;
begin
  if not exists (select 1 from chat_group_members where group_id = p_group and user_id = me and role = 'owner') then
    raise exception 'not_group_owner';
  end if;
  update chat_group_members set role = case when p_admin then 'admin' else 'member' end
  where group_id = p_group and user_id = p_user and role = case when p_admin then 'member' else 'admin' end;
  if not found or not p_admin then return; end if;
  select name into g from chat_groups where id = p_group;
  perform notify(p_user, me, 'group',
    case when is_en(p_user) then display_name_of(me) || ' made you a group admin'
         else display_name_of(me) || ' seni grup yöneticisi yaptı' end, g, '/group/' || p_group);
end; $$;
revoke execute on function set_group_admin(uuid, uuid, boolean) from public, anon;
grant execute on function set_group_admin(uuid, uuid, boolean) to authenticated;

-- Yöneticinin sildiği mesajın yerinde bunu yazabilmek için; kimin sildiği tutulmaz.
alter table chat_group_messages add column removed_by_admin boolean not null default false;

create or replace function remove_group_message(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update chat_group_messages set removed_by_admin = true
  where id = p_id and deleted_at is null and can_moderate_group(group_id, sender_id);
  if not found then raise exception 'message_not_found'; end if;
  perform wipe_group_message(p_id);
end; $$;
revoke execute on function remove_group_message(uuid) from public, anon;
grant execute on function remove_group_message(uuid) to authenticated;

-- Grubu dağıt: üyelik, mesaj, anket ve planlar grupla birlikte silinir (şikâyet edilmiş mesajın kopyası incelemede kalır).
create or replace function disband_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g text;
  others uuid[];
  u uuid;
begin
  if not exists (select 1 from chat_group_members where group_id = p_group and user_id = me and role = 'owner') then
    raise exception 'not_group_owner';
  end if;
  select name into g from chat_groups where id = p_group;
  select array_agg(user_id) into others from chat_group_members where group_id = p_group and user_id <> me;
  -- Zildeki bildirimlerde mesaj metni kalmasın.
  delete from notifications where url = '/group/' || p_group;
  delete from chat_groups where id = p_group;
  foreach u in array coalesce(others, '{}') loop
    perform notify(u, me, 'group', case when is_en(u) then 'Group was disbanded' else 'Grup dağıtıldı' end, g, null);
  end loop;
end; $$;
revoke execute on function disband_group(uuid) from public, anon;
grant execute on function disband_group(uuid) to authenticated;

-- Kurucu ayrılırsa en eski yönetici, yönetici yoksa en eski üye kurucu olur; kimse kalmazsa grup silinir.
create or replace function on_group_member_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from chat_group_members where group_id = old.group_id) then
    delete from chat_groups where id = old.group_id;
  elsif old.role = 'owner' and not exists (
    select 1 from chat_group_members where group_id = old.group_id and role = 'owner') then
    update chat_group_members set role = 'owner'
    where (group_id, user_id) = (select group_id, user_id from chat_group_members
                                 where group_id = old.group_id order by (role = 'admin') desc, joined_at limit 1);
  end if;
  return null;
end; $$;
revoke all on function on_group_member_left() from public, anon, authenticated;
