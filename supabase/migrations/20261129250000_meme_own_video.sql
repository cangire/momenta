-- Kendi videonu dublajla: üretici galeriden en fazla 20 sn'lik video yükler, video sessiz ve döngüde oynarken
-- seslendirmesi çalar. Kapak (image_url) ve denetim kareleri (video_frames) videodan alınır; yapay zekâ denetimi
-- kareleri inceler. Dosyalar yalnızca kişinin kendi meme klasöründen olabilir.

alter table memes
  add column video_url text check (char_length(video_url) <= 500),
  add column video_frames text[] check (cardinality(video_frames) <= 4);

create or replace function memes_audio_check() returns trigger
language plpgsql as $$
declare
  own text := 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/' || new.user_id || '/%';
  f text;
begin
  if new.audio_url is not null and new.audio_url not like own then
    raise exception 'Ses dosyası kullanılamaz';
  end if;
  if new.video_url is not null then
    if new.video_url not like own then raise exception 'Video kullanılamaz'; end if;
    if new.clip_youtube_id is not null then raise exception 'Video kullanılamaz'; end if;
    if new.audio_url is null then raise exception 'Videoya seslendirme ekle'; end if;
  end if;
  foreach f in array coalesce(new.video_frames, '{}') loop
    if f not like own then raise exception 'Görsel kullanılamaz'; end if;
  end loop;
  return new;
end; $$;

update storage.buckets
set file_size_limit = 30 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
                               'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm',
                               'video/mp4', 'video/quicktime']
where id = 'memes';

create or replace function orphan_storage_objects(p_limit int default 500)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = public, storage as $$
  with refs as (
    select image_url as url from public.memes
    union all select audio_url from public.memes
    union all select video_url from public.memes
    union all select unnest(video_frames) from public.memes
    union all select cover_url from public.creations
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
