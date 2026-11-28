-- Üreticiler kendi eserlerini (GIF / meme dışında) akışta öne çıkarabilir: başvuru yönetici onayından geçer,
-- onaylanınca sponsorlu kart olarak eserin türünü seven kişilere gösterilir. Sonuç üreticiye bildirilir.

alter table sponsored_placements
  add column creation_id uuid references creations on delete cascade,
  add column status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  add column requested_by uuid references profiles on delete set null,
  add column review_note text check (char_length(review_note) <= 300);
alter table sponsored_placements drop constraint sponsored_placements_check;
alter table sponsored_placements add constraint sponsored_placements_target_check
  check (link_url is not null or media_id is not null or creation_id is not null);
create index on sponsored_placements (creation_id);
create policy "üretici kendi başvurusunu görür" on sponsored_placements for select using (requested_by = auth.uid());

-- Üretici: eserini öne çıkarma başvurusu (7 / 14 / 30 gün). Aynı eser için bekleyen ya da süren başvuru varken yenisi
-- açılmaz; kişi başı en fazla 3 bekleyen başvuru.
create or replace function request_creation_promo(p_creation uuid, p_title text, p_body text, p_days int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c creations;
  pid uuid;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  select * into c from creations where id = p_creation;
  if c.id is null or c.user_id <> auth.uid() then raise exception 'Yalnızca kendi eserini öne çıkarabilirsin'; end if;
  if not is_creator(auth.uid()) then raise exception 'Öne çıkarmak için üretici üyeliği gerekiyor'; end if;
  if p_days not in (7, 14, 30) then raise exception 'Süre 7, 14 ya da 30 gün olmalı'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 2 and 80 then raise exception 'Başlık 2–80 karakter olmalı'; end if;
  if char_length(coalesce(p_body, '')) > 200 then raise exception 'Açıklama en fazla 200 karakter'; end if;
  if exists (
    select 1 from sponsored_placements s where s.creation_id = p_creation
      and (s.status = 'pending' or (s.status = 'approved' and s.active and (s.ends_at is null or s.ends_at > now())))
  ) then raise exception 'Bu eser için zaten bekleyen ya da süren bir öne çıkarma var'; end if;
  if (select count(*) from sponsored_placements where requested_by = auth.uid() and status = 'pending') >= 3 then
    raise exception 'En fazla 3 bekleyen başvurun olabilir';
  end if;

  insert into sponsored_placements (advertiser, title, body, image_url, cta_label, media_id, creation_id,
    target_types, starts_at, ends_at, active, weight, status, requested_by, created_by)
  select left(coalesce(p.display_name, p.username), 60), trim(p_title), nullif(trim(coalesce(p_body, '')), ''),
         c.cover_url, case when c.kind in ('article', 'book') then 'Oku' when c.kind = 'game' then 'Oyna'
                           when c.kind = 'music' then 'Dinle' else 'İzle' end,
         c.media_id, c.id, array[creation_media_type(c.kind)], now(), now() + make_interval(days => p_days),
         true, 1, 'pending', auth.uid(), auth.uid()
  from profiles p where p.id = auth.uid()
  returning id into pid;
  return pid;
end; $$;
revoke execute on function request_creation_promo(uuid, text, text, int) from public, anon;
grant execute on function request_creation_promo(uuid, text, text, int) to authenticated;

-- Üretici: eserinin son öne çıkarma başvurusu ve sonuçları.
create or replace function my_creation_promo(p_creation uuid)
returns table (id uuid, status text, title text, body text, starts_at timestamptz, ends_at timestamptz,
               review_note text, views int, clicks int)
language sql stable security definer set search_path = public as $$
  select s.id, s.status, s.title, s.body, s.starts_at, s.ends_at, s.review_note,
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'view'),
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'click')
  from sponsored_placements s
  where s.creation_id = p_creation and s.requested_by = auth.uid()
  order by s.created_at desc
  limit 1;
$$;
revoke execute on function my_creation_promo(uuid) from public, anon;
grant execute on function my_creation_promo(uuid) to authenticated;

-- Yönetici: başvuruyu onayla / reddet. Onayda süre bugünden başlar.
create or replace function admin_review_promo(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s sponsored_placements;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into s from sponsored_placements where id = p_id;
  if s.id is null or s.status <> 'pending' then raise exception 'Bekleyen başvuru bulunamadı'; end if;
  if p_approve then
    update sponsored_placements set status = 'approved', active = true, starts_at = now(),
      ends_at = now() + (coalesce(s.ends_at, s.starts_at + interval '7 days') - s.starts_at),
      review_note = nullif(trim(coalesce(p_note, '')), '')
    where id = p_id;
    perform notify(s.requested_by, null, 'promo', 'Öne çıkarman onaylandı',
      '"' || s.title || '" artık akışta, ilgilenebilecek kişilere gösteriliyor.', '/creation/' || s.creation_id);
  else
    update sponsored_placements set status = 'rejected', active = false,
      review_note = nullif(trim(coalesce(p_note, '')), '')
    where id = p_id;
    perform notify(s.requested_by, null, 'promo', 'Öne çıkarma başvurun onaylanmadı',
      coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Başvurun reklam kurallarına uymadığı için onaylanmadı.'),
      '/creation/' || s.creation_id);
  end if;
end; $$;
revoke execute on function admin_review_promo(uuid, boolean, text) from public, anon;
grant execute on function admin_review_promo(uuid, boolean, text) to authenticated;

-- Akış: yalnızca onaylı kartlar; eser kartları eserin sayfasına götürsün diye creation_id de döner.
drop function my_sponsored(int);
create function my_sponsored(p_limit int default 3)
returns table (
  id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text,
  media_id uuid, media_title text, media_poster text, creation_id uuid
)
language sql volatile security definer set search_path = public as $$
  with taste as (
    select m.type, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = auth.uid() and (coalesce(l.rating, 0) >= 7 or l.status in ('completed', 'planned', 'in_progress'))
    order by l.updated_at desc
    limit 300
  ),
  my_types as (select distinct type from taste),
  my_genres as (select distinct g from taste, unnest(taste.genres) g),
  scored as (
    select s.*,
      s.weight
        * (1 + case when cardinality(s.target_types) = 0 then 0
                    when exists (select 1 from my_types t where t.type = any (s.target_types)) then 2 else -1 end)
        * (1 + (select count(*) from my_genres mg where mg.g = any (s.target_genres)))
        * random() as score,
      (cardinality(s.target_types) = 0 or exists (select 1 from my_types t where t.type = any (s.target_types)))
        as type_ok
    from sponsored_placements s
    where s.active and s.status = 'approved' and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
      and (s.requested_by is null or s.requested_by <> auth.uid())
  )
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url,
         s.media_id, m.title, m.poster_url, s.creation_id
  from scored s
  left join media_items m on m.id = s.media_id
  where auth.uid() is not null and s.type_ok
  order by s.score desc
  limit least(p_limit, 5);
$$;
revoke execute on function my_sponsored(int) from public, anon;
grant execute on function my_sponsored(int) to authenticated;

drop function admin_ad_stats();
create function admin_ad_stats()
returns table (
  id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text, media_id uuid,
  target_types media_type[], target_genres text[], starts_at timestamptz, ends_at timestamptz, active boolean,
  weight int, views int, clicks int, status text, creation_id uuid, requested_by_username text
)
language sql stable security definer set search_path = public as $$
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url, s.media_id,
         s.target_types, s.target_genres, s.starts_at, s.ends_at, s.active, s.weight,
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'view'),
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'click'),
         s.status, s.creation_id, p.username
  from sponsored_placements s
  left join profiles p on p.id = s.requested_by
  where is_admin()
  order by (s.status = 'pending') desc, s.active desc, s.created_at desc;
$$;
revoke execute on function admin_ad_stats() from public, anon;
grant execute on function admin_ad_stats() to authenticated;
