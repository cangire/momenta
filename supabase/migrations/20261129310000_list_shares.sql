-- Gizli listeyi belirli kişilerle paylaş ("bunları izleyelim", "bunları dinliyorum, nasıl?"): akışta görünmez,
-- yalnızca sahibi ve paylaşılan kişiler görür. Paylaşılan kişiye bildirim gider.

create table list_shares (
  list_id uuid not null references lists on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index on list_shares (user_id);
alter table list_shares enable row level security;
create policy "paylaşımı gör" on list_shares for select
  using (user_id = auth.uid() or exists (select 1 from lists l where l.id = list_id and l.user_id = auth.uid()));
create policy "paylaşımı kaldır" on list_shares for delete
  using (user_id = auth.uid() or exists (select 1 from lists l where l.id = list_id and l.user_id = auth.uid()));

create or replace function can_see_list(p_list uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from lists l
    where l.id = p_list
      and (l.user_id = auth.uid()
        or (l.is_public and not is_blocked_between(auth.uid(), l.user_id))
        or exists (select 1 from list_shares s where s.list_id = l.id and s.user_id = auth.uid()))
  );
$$;

drop policy "listeleri gör" on lists;
create policy "listeleri gör" on lists for select
  using (user_id = auth.uid()
    or (is_public and not is_blocked_between(auth.uid(), user_id))
    or exists (select 1 from list_shares s where s.list_id = id and s.user_id = auth.uid()));

-- Sahibi: listeyi kişilerle paylaş (en fazla 20 kişi / seferde), isteğe bağlı mesajla.
create or replace function share_list(p_list uuid, p_users uuid[], p_message text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  l lists;
  u uuid;
  n int := 0;
  me text;
begin
  select * into l from lists where id = p_list;
  if l.id is null or l.user_id <> auth.uid() then raise exception 'Yalnızca kendi listeni paylaşabilirsin'; end if;
  if cardinality(p_users) > 20 then raise exception 'En fazla 20 kişi seç'; end if;
  me := display_name_of(auth.uid());
  foreach u in array p_users loop
    continue when u = auth.uid() or is_blocked_between(auth.uid(), u);
    insert into list_shares (list_id, user_id) values (p_list, u) on conflict do nothing;
    perform notify(u, auth.uid(), 'list', me || ' seninle bir liste paylaştı',
      coalesce(nullif(trim(coalesce(p_message, '')), '') || ' · ', '') || '“' || l.title || '”', '/list/' || p_list);
    n := n + 1;
  end loop;
  return n;
end; $$;
revoke execute on function share_list(uuid, uuid[], text) from public, anon;
grant execute on function share_list(uuid, uuid[], text) to authenticated;

-- Sahibi: listenin paylaşıldığı kişiler.
create or replace function list_shared_with(p_list uuid)
returns table (user_id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from list_shares s join profiles p on p.id = s.user_id
  where s.list_id = p_list and exists (select 1 from lists l where l.id = p_list and l.user_id = auth.uid())
  order by s.shared_at desc;
$$;
revoke execute on function list_shared_with(uuid) from public, anon;
grant execute on function list_shared_with(uuid) to authenticated;
