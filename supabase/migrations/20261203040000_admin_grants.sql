-- Yönetici araçları: isteğe bağlı üyelik verme (hediye) ve eseri ücretsiz öne çıkarma.

-- ---------------------------------------------------------------- Hediye üyelik
-- Satın alınan süreden ayrı tutulur: RevenueCat'in "süre doldu" olayı hediyeyi silmesin. Geçerli üyelik ikisinden
-- hangisi daha uzunsa odur.
alter table memberships
  add column if not exists creator_comp_until timestamptz,
  add column if not exists supporter_comp_until timestamptz,
  add column if not exists comp_by uuid references profiles on delete set null,
  add column if not exists comp_note text check (char_length(comp_note) <= 200);

create or replace function is_creator(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select value::text::boolean from app_config where key = 'creator_paywall'), false)
      or exists (select 1 from memberships where user_id = p_user
                 and greatest(creator_until, creator_comp_until) > now());
$$;

create or replace function promo_free_available(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where user_id = p_user
                 and greatest(creator_until, creator_comp_until) > now())
     and not exists (select 1 from sponsored_placements
                     where requested_by = p_user and free_credit and paid_at > now() - interval '30 days');
$$;

-- Destekçi rozeti: istemci değiştiremez; sunucu (webhook) ve yönetici fonksiyonları değiştirebilir.
create or replace function protect_supporter_flag() returns trigger
language plpgsql as $$
begin
  if new.is_supporter is distinct from old.is_supporter
     and coalesce(auth.role(), '') in ('authenticated', 'anon')
     and coalesce(current_setting('momenta.allow_supporter', true), '') <> '1' then
    new.is_supporter := old.is_supporter;
  end if;
  return new;
end; $$;

-- Süresi biten rozetler (satın alma ya da hediye) her saat kapansın.
select cron.unschedule('supporter-expiry');
select cron.schedule('supporter-expiry', '15 * * * *', $$
  update profiles p set is_supporter = false
  where p.is_supporter and not exists (
    select 1 from memberships m where m.user_id = p.id
      and greatest(m.supporter_until, m.supporter_comp_until) > now());
$$);

-- Yönetici: kullanıcıya üyelik ver (p_days null = süresiz) ya da geri al (p_grant false).
create or replace function admin_set_membership(
  p_username text, p_plan text, p_grant boolean, p_days int default null, p_note text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_until timestamptz;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_plan not in ('creator', 'supporter') then raise exception 'invalid plan'; end if;
  select id into v_user from profiles where username = lower(trim(both '@' from trim(p_username)));
  if v_user is null then return 'not_found'; end if;
  v_until := case when not p_grant then null
                  when p_days is null then now() + interval '100 years'
                  else now() + make_interval(days => p_days) end;

  insert into memberships (user_id) values (v_user) on conflict (user_id) do nothing;
  if p_plan = 'creator' then
    update memberships set creator_comp_until = v_until, comp_by = auth.uid(),
      comp_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now() where user_id = v_user;
  else
    update memberships set supporter_comp_until = v_until, comp_by = auth.uid(),
      comp_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now() where user_id = v_user;
    perform set_config('momenta.allow_supporter', '1', true);
    update profiles set is_supporter = exists (
      select 1 from memberships m where m.user_id = v_user
        and greatest(m.supporter_until, m.supporter_comp_until) > now())
    where id = v_user;
  end if;

  if p_grant then
    perform notify(v_user, null, 'membership',
      case when p_plan = 'creator' then 'Üretici üyeliğin açıldı' else 'Destekçi üyeliğin açıldı' end,
      case when p_days is null then 'Momenta ekibi sana süresiz üyelik tanımladı.'
           else 'Momenta ekibi sana ' || p_days || ' günlük üyelik tanımladı.' end,
      '/membership');
  end if;
  return 'ok';
end; $$;
revoke all on function admin_set_membership(text, text, boolean, int, text) from public;
grant execute on function admin_set_membership(text, text, boolean, int, text) to authenticated;

-- Yönetici: hediye üyelikler listesi.
create or replace function admin_list_memberships()
returns table (username text, display_name text, creator_until timestamptz, supporter_until timestamptz,
               creator_comp_until timestamptz, supporter_comp_until timestamptz, comp_by text, comp_note text)
language sql stable security definer set search_path = public as $$
  select p.username, p.display_name, m.creator_until, m.supporter_until, m.creator_comp_until,
         m.supporter_comp_until, b.username, m.comp_note
  from memberships m
  join profiles p on p.id = m.user_id
  left join profiles b on b.id = m.comp_by
  where is_admin()
    and (m.creator_comp_until > now() or m.supporter_comp_until > now()
         or m.creator_until > now() or m.supporter_until > now())
  order by m.updated_at desc
  limit 200;
$$;
revoke all on function admin_list_memberships() from public;
grant execute on function admin_list_memberships() to authenticated;

-- ---------------------------------------------------------------- Ücretsiz öne çıkarma
-- Bekleyen ya da ödeme bekleyen başvuruyu ödemesiz yayına al (üyenin aylık ücretsiz hakkını kullanmaz).
create or replace function admin_start_promo_free(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s sponsored_placements;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into s from sponsored_placements where id = p_id;
  if s.id is null or s.creation_id is null or s.status not in ('pending', 'unpaid') then
    raise exception 'Bekleyen başvuru bulunamadı';
  end if;
  perform start_promo(p_id, false, 'admin:' || gen_random_uuid());
end; $$;
revoke all on function admin_start_promo_free(uuid) from public;
grant execute on function admin_start_promo_free(uuid) to authenticated;

-- Başvuru olmadan bir eseri doğrudan öne çıkar.
create or replace function admin_feature_creation(p_creation uuid, p_days int, p_title text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c creations;
  pid uuid;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_days not in (7, 14, 30) then raise exception 'Süre 7, 14 ya da 30 gün olmalı'; end if;
  select * into c from creations where id = p_creation;
  if c.id is null then raise exception 'Eser bulunamadı'; end if;
  if exists (
    select 1 from sponsored_placements s where s.creation_id = p_creation
      and s.status = 'approved' and s.active and (s.ends_at is null or s.ends_at > now())
  ) then raise exception 'Bu eser zaten öne çıkarılıyor'; end if;

  insert into sponsored_placements (advertiser, title, body, image_url, cta_label, media_id, creation_id,
    target_types, starts_at, ends_at, active, weight, status, requested_by, created_by, days)
  select left(coalesce(p.display_name, p.username), 60),
         left(coalesce(nullif(trim(coalesce(p_title, '')), ''), c.title), 80), null,
         c.cover_url, case when c.kind in ('article', 'book') then 'Oku' when c.kind = 'game' then 'Oyna'
                           when c.kind = 'music' then 'Dinle' else 'İzle' end,
         c.media_id, c.id, array[creation_media_type(c.kind)], now(), now() + make_interval(days => p_days),
         false, 1, 'pending', c.user_id, auth.uid(), p_days
  from profiles p where p.id = c.user_id
  returning id into pid;
  perform start_promo(pid, false, 'admin:' || gen_random_uuid());
  return pid;
end; $$;
revoke all on function admin_feature_creation(uuid, int, text) from public;
grant execute on function admin_feature_creation(uuid, int, text) to authenticated;
