-- Yönetici ekleme / kaldırma: uygulamadaki yönetici panelinden (eskiden yalnızca SQL ile).
-- Kendini kaldırmak ve son yöneticiyi kaldırmak engellenir; kimin eklediği (added_by) tutulur.
alter table admins add column if not exists added_by uuid references profiles on delete set null;

create or replace function admin_list()
returns table (user_id uuid, username text, display_name text, avatar_url text, created_at timestamptz, added_by text)
language sql
stable
security definer
set search_path = public
as $$
  select a.user_id, p.username, p.display_name, p.avatar_url, a.created_at, b.username
  from admins a
  join profiles p on p.id = a.user_id
  left join profiles b on b.id = a.added_by
  where is_admin()
  order by a.created_at;
$$;
revoke all on function admin_list() from public;
grant execute on function admin_list() to authenticated;

create or replace function admin_set(p_username text, p_grant boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target uuid;
begin
  if not is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id into v_target from profiles where username = lower(trim(both '@' from trim(p_username)));
  if v_target is null then
    return 'not_found';
  end if;
  if p_grant then
    insert into admins (user_id, added_by) values (v_target, auth.uid()) on conflict (user_id) do nothing;
    if not found then return 'already'; end if;
  else
    if v_target = auth.uid() then return 'self'; end if;
    if (select count(*) from admins) <= 1 then return 'last'; end if;
    delete from admins where user_id = v_target;
    if not found then return 'not_admin'; end if;
  end if;
  return 'ok';
end;
$$;
revoke all on function admin_set(text, boolean) from public;
grant execute on function admin_set(text, boolean) to authenticated;
