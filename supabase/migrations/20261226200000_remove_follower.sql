-- Takipçiyi çıkarma: takip satırını yalnızca takip eden silebiliyordu. Kişiye bildirim gitmez; engel değildir,
-- isterse yeniden takip edebilir (gizli hesapta yeniden istek göndermesi gerekir).
create or replace function remove_follower(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Giriş yap'; end if;
  delete from follows where follower_id = p_user and following_id = auth.uid();
end; $$;
revoke execute on function remove_follower(uuid) from public, anon;
grant execute on function remove_follower(uuid) to authenticated;
