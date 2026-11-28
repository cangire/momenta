-- Akışta alakalı reklamlar (sponsorlu kartlar): yönetici panelinden girilir, kullanıcının zevkine göre seçilir
-- (içerik türü ve tür / genre eşleşmesi). Gösterim ve tıklama kişi başına günde bir kez sayılır.

create table sponsored_placements (
  id uuid primary key default gen_random_uuid(),
  advertiser text not null check (char_length(advertiser) between 2 and 60),
  title text not null check (char_length(title) between 2 and 80),
  body text check (char_length(body) <= 200),
  image_url text check (char_length(image_url) <= 500),
  cta_label text not null default 'İncele' check (char_length(cta_label) between 2 and 24),
  link_url text check (link_url ~ '^https://' and char_length(link_url) <= 500),
  -- Uygulama içi içerik (ör. yeni bir filmin sayfası); bağlantı yoksa kart buraya götürür.
  media_id uuid references media_items on delete set null,
  target_types media_type[] not null default '{}',
  target_genres text[] not null default '{}',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  weight int not null default 1 check (weight between 1 and 10),
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  check (link_url is not null or media_id is not null)
);
alter table sponsored_placements enable row level security;
create policy "yönetici reklamları yönetir" on sponsored_placements for all using (is_admin()) with check (is_admin());

create table ad_events (
  placement_id uuid not null references sponsored_placements on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  kind text not null check (kind in ('view', 'click')),
  day date not null default current_date,
  primary key (placement_id, user_id, kind, day)
);
alter table ad_events enable row level security;
create index on ad_events (placement_id, kind);

-- Reklam görselleri: yalnızca yöneticiler yükler.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ads', 'ads', true, 3 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
create policy "reklam görseli yükle (yönetici)" on storage.objects for insert to authenticated
  with check (bucket_id = 'ads' and is_admin());
create policy "reklam görselini sil (yönetici)" on storage.objects for delete to authenticated
  using (bucket_id = 'ads' and is_admin());

-- Kullanıcıya uygun sponsorlu kartlar: zevk profili (puan verdiği / bitirdiği / izleyeceği içeriklerin türleri ve
-- genre'leri) ile eşleşme; hedeflemesiz kartlar herkese. Ağırlık × eşleşme × rastgelelik ile sıralanır.
create or replace function my_sponsored(p_limit int default 3)
returns table (
  id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text,
  media_id uuid, media_title text, media_poster text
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
    where s.active and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
  )
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url,
         s.media_id, m.title, m.poster_url
  from scored s
  left join media_items m on m.id = s.media_id
  where auth.uid() is not null and s.type_ok
  order by s.score desc
  limit least(p_limit, 5);
$$;
revoke execute on function my_sponsored(int) from public, anon;
grant execute on function my_sponsored(int) to authenticated;

create or replace function log_ad_event(p_placement uuid, p_kind text) returns void
language sql security definer set search_path = public as $$
  insert into ad_events (placement_id, user_id, kind)
  select p_placement, auth.uid(), p_kind
  where auth.uid() is not null and p_kind in ('view', 'click')
    and exists (select 1 from sponsored_placements where id = p_placement)
  on conflict do nothing;
$$;
revoke execute on function log_ad_event(uuid, text) from public, anon;
grant execute on function log_ad_event(uuid, text) to authenticated;

-- Yönetici: kartlar ve istatistikleri (tekil gösterim / tıklama, tıklama oranı).
create or replace function admin_ad_stats()
returns table (
  id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text, media_id uuid,
  target_types media_type[], target_genres text[], starts_at timestamptz, ends_at timestamptz, active boolean,
  weight int, views int, clicks int
)
language sql stable security definer set search_path = public as $$
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url, s.media_id,
         s.target_types, s.target_genres, s.starts_at, s.ends_at, s.active, s.weight,
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'view'),
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'click')
  from sponsored_placements s
  where is_admin()
  order by s.active desc, s.created_at desc;
$$;
revoke execute on function admin_ad_stats() from public, anon;
grant execute on function admin_ad_stats() to authenticated;
