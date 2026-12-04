-- Profile sabitlenen eser: kişi eserlerinden birini seçer, profilinde "Eserlerim"in başında büyük gösterilir.
-- Yalnızca kendi eseri seçilebilir; eser silinince seçim kalkar.
alter table profiles add column if not exists pinned_creation_id uuid references creations(id) on delete set null;

create or replace function profiles_check_pinned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pinned_creation_id is not null and new.pinned_creation_id is distinct from old.pinned_creation_id
     and not exists (select 1 from creations c where c.id = new.pinned_creation_id and c.user_id = new.id) then
    raise exception 'Yalnızca kendi eserini sabitleyebilirsin';
  end if;
  return new;
end; $$;
drop trigger if exists profiles_check_pinned on profiles;
create trigger profiles_check_pinned before update of pinned_creation_id on profiles
  for each row execute function profiles_check_pinned();
