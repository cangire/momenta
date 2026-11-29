-- Ücretli öne çıkarma: eser paylaşan herkes başvurabilir (üyelik şartı kalktı). Akış: başvuru → yönetici onayı →
-- "ödeme bekliyor" (unpaid) → uygulama içi satın alma (RevenueCat webhook'u activate_paid_promo'yu çağırır) → yayında.
-- Önce onay, sonra ödeme: reddedilen başvuru için para alınmaz (App Store'da iadeyi geliştirici yapamıyor).
-- Üretici üyeleri ayda bir öne çıkarmayı ücretsiz yapar (onayda doğrudan başlar).
-- Öne çıkan eserler akışta sponsorlu kart olarak ve "Sizden gelenler"in üstündeki şeritte görünür.

do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'sponsored_placements'::regclass and pg_get_constraintdef(oid) like '%status = ANY%';
  if c is not null then execute format('alter table sponsored_placements drop constraint %I', c); end if;
end $$;

alter table sponsored_placements
  add constraint sponsored_placements_status_check
    check (status in ('pending', 'unpaid', 'approved', 'rejected')),
  add column days int check (days in (7, 14, 30)),
  add column paid_at timestamptz,
  add column payment_ref text unique,
  add column free_credit boolean not null default false;

-- Önceki başvuruların süresi (başlangıç–bitiş farkından).
update sponsored_placements
set days = case when ends_at - starts_at <= interval '8 days' then 7
                when ends_at - starts_at <= interval '15 days' then 14 else 30 end
where creation_id is not null and days is null and ends_at is not null;

-- Satın alındı ama o an ödeme bekleyen başvuru yoktu (ör. iki kez basıldı): hak kaybolmasın, sonraki onayda kullanılır.
create table promo_credits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  days int not null check (days in (7, 14, 30)),
  payment_ref text not null unique,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table promo_credits enable row level security;
create policy "kendi öne çıkarma hakları" on promo_credits for select using (user_id = auth.uid());

/** Kişinin bu ayki ücretsiz hakkı var mı (üretici üyeliği gerçekten ödenmiş olmalı; ücret kapalıyken değil). */
create or replace function promo_free_available(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where user_id = p_user and creator_until > now())
     and not exists (select 1 from sponsored_placements
                     where requested_by = p_user and free_credit and paid_at > now() - interval '30 days');
$$;
revoke execute on function promo_free_available(uuid) from public, anon;
grant execute on function promo_free_available(uuid) to authenticated;

/** Yayına al (ödendi ya da ücretsiz hak). */
create or replace function start_promo(p_id uuid, p_free boolean, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare s sponsored_placements;
begin
  update sponsored_placements
  set status = 'approved', active = true, starts_at = now(),
      ends_at = now() + make_interval(days => coalesce(days, 7)),
      paid_at = now(), free_credit = p_free, payment_ref = p_ref
  where id = p_id
  returning * into s;
  perform notify(s.requested_by, null, 'promo', 'Öne çıkarman başladı',
    '"' || s.title || '" ' || coalesce(s.days, 7) || ' gün boyunca ilgilenebilecek kişilere gösterilecek.',
    '/creation/' || s.creation_id);
end; $$;
revoke execute on function start_promo(uuid, boolean, text) from public, anon, authenticated;

create or replace function request_creation_promo(p_creation uuid, p_title text, p_body text, p_days int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c creations;
  pid uuid;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  select * into c from creations where id = p_creation;
  if c.id is null or c.user_id <> auth.uid() then raise exception 'Yalnızca kendi eserini öne çıkarabilirsin'; end if;
  if p_days not in (7, 14, 30) then raise exception 'Süre 7, 14 ya da 30 gün olmalı'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 2 and 80 then raise exception 'Başlık 2–80 karakter olmalı'; end if;
  if char_length(coalesce(p_body, '')) > 200 then raise exception 'Açıklama en fazla 200 karakter'; end if;
  if exists (
    select 1 from sponsored_placements s where s.creation_id = p_creation
      and (s.status in ('pending', 'unpaid') or (s.status = 'approved' and s.active and (s.ends_at is null or s.ends_at > now())))
  ) then raise exception 'Bu eser için zaten bekleyen ya da süren bir öne çıkarma var'; end if;
  if (select count(*) from sponsored_placements where requested_by = auth.uid() and status in ('pending', 'unpaid')) >= 3 then
    raise exception 'En fazla 3 bekleyen başvurun olabilir';
  end if;

  insert into sponsored_placements (advertiser, title, body, image_url, cta_label, media_id, creation_id,
    target_types, starts_at, ends_at, active, weight, status, requested_by, created_by, days)
  select left(coalesce(p.display_name, p.username), 60), trim(p_title), nullif(trim(coalesce(p_body, '')), ''),
         c.cover_url, case when c.kind in ('article', 'book') then 'Oku' when c.kind = 'game' then 'Oyna'
                           when c.kind = 'music' then 'Dinle' else 'İzle' end,
         c.media_id, c.id, array[creation_media_type(c.kind)], now(), now() + make_interval(days => p_days),
         false, 1, 'pending', auth.uid(), auth.uid(), p_days
  from profiles p where p.id = auth.uid()
  returning id into pid;
  return pid;
end; $$;

-- Yönetici onayı: ücretsiz hak ya da önceden alınmış hak varsa hemen başlar; yoksa "ödeme bekliyor".
create or replace function admin_review_promo(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  s sponsored_placements;
  cr promo_credits;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into s from sponsored_placements where id = p_id;
  if s.id is null or s.status <> 'pending' then raise exception 'Bekleyen başvuru bulunamadı'; end if;
  update sponsored_placements set review_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
  if not p_approve then
    update sponsored_placements set status = 'rejected', active = false where id = p_id;
    perform notify(s.requested_by, null, 'promo', 'Öne çıkarma başvurun onaylanmadı',
      coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Başvurun reklam kurallarına uymadığı için onaylanmadı.'),
      '/creation/' || s.creation_id);
    return;
  end if;
  if s.creation_id is null or s.requested_by is null then
    -- Yönetici reklamı: ödeme yok.
    update sponsored_placements set status = 'approved', active = true where id = p_id;
    return;
  end if;
  select * into cr from promo_credits where user_id = s.requested_by and used_at is null order by created_at limit 1;
  if cr.id is not null then
    update promo_credits set used_at = now() where id = cr.id;
    update sponsored_placements set days = cr.days where id = p_id;
    perform start_promo(p_id, false, cr.payment_ref);
  elsif promo_free_available(s.requested_by) then
    perform start_promo(p_id, true, null);
  else
    update sponsored_placements set status = 'unpaid', active = false where id = p_id;
    perform notify(s.requested_by, null, 'promo', 'Öne çıkarman onaylandı',
      '"' || s.title || '" için ödemeyi yapınca hemen yayına girer. Eserinin sayfasına dokun.',
      '/creation/' || s.creation_id);
  end if;
end; $$;

-- Webhook (service role): satın alınan süreyle kişinin ödeme bekleyen başvurusunu başlat; yoksa hak olarak sakla.
create or replace function activate_paid_promo(p_user uuid, p_days int, p_ref text) returns text
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if exists (select 1 from sponsored_placements where payment_ref = p_ref)
     or exists (select 1 from promo_credits where payment_ref = p_ref) then
    return 'duplicate';
  end if;
  select id into pid from sponsored_placements
  where requested_by = p_user and status = 'unpaid'
  order by (days = p_days) desc, created_at desc limit 1;
  if pid is null then
    insert into promo_credits (user_id, days, payment_ref) values (p_user, p_days, p_ref);
    return 'credit';
  end if;
  update sponsored_placements set days = p_days where id = pid;
  perform start_promo(pid, false, p_ref);
  return 'started';
end; $$;
revoke execute on function activate_paid_promo(uuid, int, text) from public, anon, authenticated;
grant execute on function activate_paid_promo(uuid, int, text) to service_role;

-- İade: öne çıkarma durur.
create or replace function refund_paid_promo(p_ref text) returns void
language sql security definer set search_path = public as $$
  update sponsored_placements set active = false, ends_at = now() where payment_ref = p_ref;
  update promo_credits set used_at = coalesce(used_at, now()) where payment_ref = p_ref;
$$;
revoke execute on function refund_paid_promo(text) from public, anon, authenticated;
grant execute on function refund_paid_promo(text) to service_role;

drop function my_creation_promo(uuid);
create function my_creation_promo(p_creation uuid)
returns table (id uuid, status text, title text, body text, starts_at timestamptz, ends_at timestamptz,
               review_note text, views int, clicks int, days int, free_available boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.status, s.title, s.body, s.starts_at, s.ends_at, s.review_note,
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'view'),
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'click'),
         s.days, promo_free_available(auth.uid())
  from sponsored_placements s
  where s.creation_id = p_creation and s.requested_by = auth.uid()
  order by s.created_at desc
  limit 1;
$$;
revoke execute on function my_creation_promo(uuid) from public, anon;
grant execute on function my_creation_promo(uuid) to authenticated;

-- "Sizden gelenler" şeridi: yayındaki öne çıkarmalar, kişinin zevkine yakın olanlar önce (karıştırılarak).
create or replace function featured_creations(p_limit int default 8)
returns table (placement_id uuid, creation_id uuid, title text, kind text, cover_url text, username text,
               display_name text)
language sql volatile security definer set search_path = public as $$
  with taste as (
    select m.type, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = auth.uid() and (coalesce(l.rating, 0) >= 7 or l.status in ('completed', 'planned', 'in_progress'))
    order by l.updated_at desc
    limit 300
  ),
  my_types as (select distinct type from taste),
  my_genres as (select distinct g from taste, unnest(taste.genres) g)
  select s.id, c.id, c.title, c.kind::text, c.cover_url, p.username, p.display_name
  from sponsored_placements s
  join creations c on c.id = s.creation_id
  join profiles p on p.id = c.user_id
  where s.active and s.status = 'approved' and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
  order by (1 + case when exists (select 1 from my_types t where t.type = any (s.target_types)) then 2 else 0 end)
           * (1 + (select count(*) from my_genres mg where mg.g = any (s.target_genres)))
           * random() desc
  limit least(p_limit, 12);
$$;
revoke execute on function featured_creations(int) from public, anon;
grant execute on function featured_creations(int) to authenticated;

drop function admin_ad_stats();
create function admin_ad_stats()
returns table (
  id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text, media_id uuid,
  target_types media_type[], target_genres text[], starts_at timestamptz, ends_at timestamptz, active boolean,
  weight int, views int, clicks int, status text, creation_id uuid, requested_by_username text, days int,
  paid boolean
)
language sql stable security definer set search_path = public as $$
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url, s.media_id,
         s.target_types, s.target_genres, s.starts_at, s.ends_at, s.active, s.weight,
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'view'),
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'click'),
         s.status, s.creation_id, p.username, s.days, s.payment_ref is not null
  from sponsored_placements s
  left join profiles p on p.id = s.requested_by
  where is_admin()
  order by (s.status = 'pending') desc, s.active desc, s.created_at desc;
$$;
revoke execute on function admin_ad_stats() from public, anon;
grant execute on function admin_ad_stats() to authenticated;
