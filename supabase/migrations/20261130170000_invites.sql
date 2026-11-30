-- Arkadaş daveti: yeni kullanıcı kayıt olurken (ilk 7 gün içinde, bir kez) davet edeni belirtir; ikisi birbirini
-- takip eder ve davet edene bildirim gider.
alter table profiles add column invited_by uuid references profiles on delete set null;

create or replace function accept_invite(p_username text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me profiles;
  inviter profiles;
  who text;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then return 'no_profile'; end if;
  if me.invited_by is not null then return 'already'; end if;
  if me.created_at < now() - interval '7 days' then return 'too_late'; end if;
  select * into inviter from profiles where lower(username) = lower(trim(both '@' from trim(p_username)));
  if inviter.id is null then return 'not_found'; end if;
  if inviter.id = me.id then return 'self'; end if;
  if is_blocked_between(me.id, inviter.id) then return 'blocked'; end if;

  update profiles set invited_by = inviter.id where id = me.id;
  insert into follows (follower_id, following_id) values (me.id, inviter.id), (inviter.id, me.id)
    on conflict do nothing;
  who := coalesce(me.display_name, me.username);
  perform notify(inviter.id, me.id, 'follow',
    case when inviter.locale = 'en' then who || ' joined Momenta from your invite' else who || ' davetinle Momenta''ya katıldı' end,
    case when inviter.locale = 'en' then 'You now follow each other.' else 'Artık birbirinizi takip ediyorsunuz.' end,
    '/user/' || me.username);
  return 'ok';
end; $$;
revoke execute on function accept_invite(text) from public, anon;
grant execute on function accept_invite(text) to authenticated;
