-- Aynı cihazda hesap değişince VoIP anahtarı yeni hesaba geçsin (satır önceki kullanıcıya aitken doğrudan
-- güncelleme RLS'e takılır).
create or replace function save_voip_token(p_token text, p_sandbox boolean) returns void
language sql security definer set search_path = public as $$
  insert into voip_tokens (token, user_id, sandbox, updated_at)
  select p_token, auth.uid(), p_sandbox, now()
  where auth.uid() is not null
  on conflict (token) do update set user_id = excluded.user_id, sandbox = excluded.sandbox, updated_at = now();
$$;
revoke execute on function save_voip_token(text, boolean) from public, anon;
grant execute on function save_voip_token(text, boolean) to authenticated;
