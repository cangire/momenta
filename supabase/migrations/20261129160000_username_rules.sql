-- Kullanıcı adı denetimleri: benzersizlik zaten unique; ayrıca ayrılmış adlar (yönetici, destek, momenta…) alınamaz
-- ve kayıt ekranı anlık "bu ad uygun mu?" diye sorabilir.

create or replace function username_reserved(p text) returns boolean
language sql immutable as $$
  select lower(p) = any (array[
    'admin', 'administrator', 'root', 'momenta', 'momentaapp', 'destek', 'support', 'yardim', 'help', 'moderator',
    'moderasyon', 'yonetici', 'resmi', 'official', 'system', 'sistem', 'null', 'undefined', 'api', 'www', 'mail',
    'info', 'iletisim', 'contact', 'security', 'guvenlik', 'staff', 'team', 'ekip'
  ]) or lower(p) like 'momenta%' and lower(p) <> 'momenta_fan';
$$;

create or replace function check_username() returns trigger
language plpgsql as $$
begin
  if (tg_op = 'INSERT' or new.username is distinct from old.username) and username_reserved(new.username) then
    raise exception 'Bu kullanıcı adı kullanılamaz' using errcode = '23514';
  end if;
  return new;
end; $$;
create trigger profiles_check_username before insert or update on profiles
  for each row execute function check_username();

-- Kayıt / profil düzenleme: 'ok' | 'invalid' | 'reserved' | 'taken'
create or replace function username_status(p text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p !~ '^[a-z0-9_]{3,24}$' then 'invalid'
    when username_reserved(p) then 'reserved'
    when exists (select 1 from profiles where username = p and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)) then 'taken'
    else 'ok' end;
$$;
revoke execute on function username_status(text) from public, anon;
grant execute on function username_status(text) to authenticated;
