-- Meme seslendirme: üretici GIF'e / görsele kendi sesini kaydeder; ses ayrı dosya olarak saklanır ve meme
-- gösterilirken birlikte çalar. Efekt: çalma hızı (perde düzeltmesiz: ince / kalın ses).

alter table memes
  add column audio_url text check (char_length(audio_url) <= 500),
  add column audio_rate real not null default 1 check (audio_rate between 0.5 and 2),
  add column audio_ms int check (audio_ms between 300 and 20000);

-- Ses yalnızca kişinin kendi meme klasöründen olabilir.
create or replace function memes_audio_check() returns trigger
language plpgsql as $$
begin
  if new.audio_url is not null and new.audio_url not like
     'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/' || new.user_id || '/%' then
    raise exception 'Ses dosyası kullanılamaz';
  end if;
  return new;
end; $$;
create trigger memes_audio_check before insert on memes for each row execute function memes_audio_check();

-- Meme deposu ses dosyalarını da kabul etsin.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
                               'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm']
where id = 'memes';

-- Gece temizliği ses dosyalarını sahipsiz saymasın.
create or replace function orphan_storage_objects(p_limit int default 500)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = public, storage as $$
  with refs as (
    select image_url as url from public.memes
    union all select audio_url from public.memes
    union all select cover_url from public.creations
    union all select image_url from public.sponsored_placements
    union all select cover_url from public.lists
    union all select coalesce(snapshot->>'image_url', snapshot->>'cover_url') from public.moderation_log
      where created_at > now() - interval '30 days'
    union all select snapshot->>'audio_url' from public.moderation_log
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
