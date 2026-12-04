-- Kesit paylaşma düzeltmesi:
-- 1) Reels'teki YouTube sahneleri (metadata.scene_videos) de kesit olabilir; önce yalnızca fragman / kesit listesi
--    (reel_videos) kabul ediliyordu, sahneden kesit "Bu video kullanılamaz" ile reddediliyordu.
-- 2) Editörde seçilebilen kapaklar (hq1 / hq2 / hq3) da kabul edilir; önce yalnızca hqdefault geçiyordu.
-- Seslendirme kesitte isteğe bağlı (audio_url null: kesit YouTube'un kendi sesiyle oynar).

create or replace function memes_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare m media_items;
begin
  select * into m from media_items where id = new.media_id;
  if new.clip_youtube_id is not null then
    -- İçeriğin videoları: fragman / kesit (reel_videos) ya da YouTube sahneleri (scene_videos.vids).
    if m.id is null or not exists (
      select 1 from jsonb_array_elements(
        coalesce(m.metadata->'reel_videos', '[]'::jsonb) || coalesce(m.metadata->'scene_videos'->'vids', '[]'::jsonb)
      ) v
      where v->>'key' = new.clip_youtube_id
    ) then
      raise exception 'Bu video kullanılamaz';
    end if;
    -- Kapak: videonun YouTube küçük resimlerinden biri (editörde seçilir).
    if new.image_url !~ ('^https://i\.ytimg\.com/vi/' || new.clip_youtube_id || '/(hqdefault|hq1|hq2|hq3)\.jpg$') then
      raise exception 'Bu görsel kullanılamaz';
    end if;
  elsif not (
    new.image_url like 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/' || new.user_id::text || '/%'
    or new.image_url like 'https://image.tmdb.org/t/p/%'
    or new.image_url = m.poster_url
    or new.image_url = m.metadata->>'backdrop_url'
  ) then
    raise exception 'Bu görsel kullanılamaz';
  end if;
  if (select count(*) from memes where user_id = new.user_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Bugünlük paylaşım sınırına ulaştın (anlık ve kesit); yarın tekrar dene';
  end if;
  new.top_text := nullif(trim(new.top_text), '');
  new.bottom_text := nullif(trim(new.bottom_text), '');
  return new;
end; $$;


-- Kesitte videonun kendi sesi: kullanıcı kapatmazsa açık (seslendirmeyle birlikte de çalar). Eski kesitlerde
-- seslendirme varken video sessizdi; varsayılan false bu davranışı korur.
alter table memes add column if not exists clip_original_sound boolean not null default false;
