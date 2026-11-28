-- Gece temizliği: hiçbir kayıtta kullanılmayan yüklemeler (silinen meme / eser / liste / reklamın dosyası,
-- paylaşılmadan bırakılan yükleme). Bir günden yeni dosyalara dokunulmaz (o an yüklenip kaydedilmek üzere olabilir);
-- kaldırılan içeriklerin dosyaları yönetici incelesin diye 30 gün tutulur. Silmeyi storage-cleanup fonksiyonu yapar.

create or replace function orphan_storage_objects(p_limit int default 500)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = public, storage as $$
  with refs as (
    select image_url as url from public.memes
    union all select cover_url from public.creations
    union all select image_url from public.sponsored_placements
    union all select cover_url from public.lists
    union all select coalesce(snapshot->>'image_url', snapshot->>'cover_url') from public.moderation_log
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

select cron.schedule('storage-cleanup', '30 3 * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/storage-cleanup',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
