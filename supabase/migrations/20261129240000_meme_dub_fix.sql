-- Sahne dublajı kapağı: videonun YouTube küçük resmi. Yalnızca memenin bağlı olduğu içeriğin kendi videolarından
-- (fragman / sahne kesiti; metadata.reel_videos) kesit alınabilir; rastgele bir YouTube videosu bağlanamaz.
create or replace function memes_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare m media_items;
begin
  select * into m from media_items where id = new.media_id;
  if new.clip_youtube_id is not null then
    if m.id is null or not exists (
      select 1 from jsonb_array_elements(coalesce(m.metadata->'reel_videos', '[]'::jsonb)) v
      where v->>'key' = new.clip_youtube_id
    ) then
      raise exception 'Bu video kullanılamaz';
    end if;
    if new.image_url <> 'https://i.ytimg.com/vi/' || new.clip_youtube_id || '/hqdefault.jpg' then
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
    raise exception 'Bugünlük meme sınırına ulaştın; yarın tekrar dene';
  end if;
  new.top_text := nullif(trim(new.top_text), '');
  new.bottom_text := nullif(trim(new.bottom_text), '');
  return new;
end; $$;
