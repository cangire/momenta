-- Zengin eser sayfası ve eser güncellemeleri.
-- 1) Eserde: birden çok görsel (galeri), fragman / video bağlantısı, ekip ve emeği geçenler, ek bağlantılar.
--    Yalnızca community fonksiyonu yazar (dil denetimi ve doğrulama orada).
-- 2) Güncellemeler: üretici eser sayfasında kısa duyurular paylaşır ("yeni bölüm çıktı", "fragman geldi");
--    eseri kütüphanesine ekleyenlere ve beğenenlere bildirim gider (community fonksiyonu gönderir).

alter table creations
  add column gallery_urls text[] not null default '{}' check (cardinality(gallery_urls) <= 6),
  add column video_url text check (video_url ~ '^https://' and char_length(video_url) <= 500),
  add column credits jsonb not null default '[]'::jsonb check (jsonb_typeof(credits) = 'array' and jsonb_array_length(credits) <= 20),
  add column extra_links jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_links) = 'array' and jsonb_array_length(extra_links) <= 5);

create table creation_updates (
  id uuid primary key default gen_random_uuid(),
  creation_id uuid not null references creations on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  body text not null check (char_length(body) between 2 and 500),
  link_url text check (link_url ~ '^https://' and char_length(link_url) <= 500),
  created_at timestamptz not null default now()
);
create index on creation_updates (creation_id, created_at desc);
alter table creation_updates enable row level security;
create policy "güncellemeler görünür" on creation_updates for select
  using (not is_blocked_between(auth.uid(), user_id));
create policy "kendi güncellemeni sil" on creation_updates for delete using (auth.uid() = user_id or is_admin());
revoke insert, update on creation_updates from authenticated, anon;

-- Galeri görselleri de gece temizliğinde "kullanılıyor" sayılsın.
create or replace function orphan_storage_objects(p_limit int default 500)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = public, storage as $$
  with refs as (
    select image_url as url from public.memes
    union all select audio_url from public.memes
    union all select video_url from public.memes
    union all select unnest(video_frames) from public.memes
    union all select cover_url from public.creations
    union all select unnest(gallery_urls) from public.creations
    union all select image_url from public.sponsored_placements
    union all select cover_url from public.lists
    union all select coalesce(snapshot->>'image_url', snapshot->>'cover_url') from public.moderation_log
      where created_at > now() - interval '30 days'
    union all select snapshot->>'audio_url' from public.moderation_log
      where created_at > now() - interval '30 days'
    union all select snapshot->>'video_url' from public.moderation_log
      where created_at > now() - interval '30 days'
  ),
  paths as (
    select distinct substring(url from '/storage/v1/object/public/(.*)$') as p from refs where url is not null
  )
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id in ('memes', 'creations', 'ads', 'list-covers')
    and o.created_at < now() - interval '1 day'
    and not exists (select 1 from paths where paths.p = o.bucket_id || '/' || o.name)
  order by o.created_at
  limit p_limit;
$$;
revoke execute on function orphan_storage_objects(int) from public, anon, authenticated;
grant execute on function orphan_storage_objects(int) to service_role;
