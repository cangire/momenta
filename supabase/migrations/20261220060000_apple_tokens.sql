-- Apple ile giriş: hesap silinirken Apple bağlantısının kaldırılması gerekiyor (App Store kuralı 5.1.1(v)); bunun
-- için Apple'ın yenileme anahtarı ilk girişte saklanır. İstemci yalnızca kendi anahtarını yazabilir, hiç okuyamaz;
-- delete-account (servis rolü) okur, Apple'a iptal isteği gönderir. Hesap silinince satır da silinir.

create table if not exists apple_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table apple_tokens enable row level security;
revoke all on apple_tokens from public, anon, authenticated;

create or replace function save_apple_token(p_token text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(length(p_token), 0) not between 10 and 2000 then
    return;
  end if;
  insert into apple_tokens (user_id, refresh_token, updated_at)
  values (auth.uid(), p_token, now())
  on conflict (user_id) do update set refresh_token = excluded.refresh_token, updated_at = now();
end;
$$;
revoke execute on function save_apple_token(text) from public, anon;
grant execute on function save_apple_token(text) to authenticated;
