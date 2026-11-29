-- Memeler ikiye ayrıldı: görsel olanlar "anlık", videolu olanlar (fragman kesiti dublajı, kendi videon) "kesit".
-- meme_summaries türü döner (is_clip) ve türe göre süzer (p_kind: 'still' | 'clip'). Ayrıca "Bu sesi kullan":
-- başka bir memede zaten kullanılan ses dosyası yeniden kullanılabilir. Bildirim ve hata metinleri yeni adlarla.

drop function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text, text);
create function meme_summaries(
  p_media uuid default null, p_meme uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null, p_popular boolean default false,
  p_query text default null, p_scene text default null,
  p_kind text default null
)
returns table (
  id uuid, created_at timestamptz, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text,
  like_count int, liked_by_me boolean, comment_count int, scene text, is_clip boolean
)
language sql stable security invoker set search_path = public as $$
  with base as (
    select x.*,
           (select count(*)::int from meme_likes k where k.meme_id = x.id) as likes,
           (select count(*)::int from comments c where c.target_type = 'meme' and c.target_id = x.id) as comments_n
    from memes x
    where (p_media is null or x.media_id = p_media)
      and (p_meme is null or x.id = p_meme)
      and (p_user is null or x.user_id = p_user)
      and (p_scene is null or x.scene = p_scene)
      and (p_kind is null
           or (p_kind = 'clip') = (x.clip_youtube_id is not null or x.video_url is not null))
      and (p_before is null or x.created_at < p_before)
      and (p_query is null or x.top_text ilike '%' || p_query || '%' or x.bottom_text ilike '%' || p_query || '%'
           or exists (select 1 from media_items mi where mi.id = x.media_id and mi.title ilike '%' || p_query || '%')
           or exists (select 1 from profiles pu where pu.id = x.user_id
                      and (pu.username ilike '%' || p_query || '%' or pu.display_name ilike '%' || p_query || '%')))
  )
  select b.id, b.created_at, b.image_url, b.aspect, b.top_text, b.bottom_text, b.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title,
         b.likes,
         exists (select 1 from meme_likes k where k.meme_id = b.id and k.user_id = auth.uid()),
         b.comments_n,
         b.scene,
         (b.clip_youtube_id is not null or b.video_url is not null)
  from base b
  join profiles p on p.id = b.user_id
  left join media_items m on m.id = b.media_id
  order by case when p_popular then b.likes + 2 * b.comments_n else 0 end desc, b.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text, text, text) from public, anon;
grant execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text, text, text) to authenticated;


create or replace function memes_audio_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  own text := 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/' || new.user_id || '/%';
  f text;
begin
  -- Ses: kendi klasöründen ya da başka bir memenin zaten kullandığı ses ("Bu sesi kullan").
  if new.audio_url is not null and new.audio_url not like own
     and not exists (select 1 from memes x where x.audio_url = new.audio_url and x.id <> new.id) then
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
    raise exception 'Bugünlük paylaşım sınırına ulaştın (anlık ve kesit); yarın tekrar dene';
  end if;
  new.top_text := nullif(trim(new.top_text), '');
  new.bottom_text := nullif(trim(new.bottom_text), '');
  return new;
end; $$;

create or replace function on_comment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; title text; link text;
begin
  if new.target_type = 'creation' then
    select user_id, creations.title into owner, title from creations where id = new.target_id;
    link := '/creation/' || new.target_id;
  else
    select user_id,
           case when clip_youtube_id is not null or video_url is not null then 'Kesitin' else 'Anlığın' end
      into owner, title from memes where id = new.target_id;
    link := '/meme/' || new.target_id;
  end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end,
    coalesce(title, '') || ': ' || new.body, link);
  return new;
end; $$;

create or replace function moderation_target_label(p_type text) returns text
language sql immutable as $$
  select case p_type
    when 'review' then 'Yorumun'
    when 'reply' then 'Cevabın'
    when 'comment' then 'Yorumun'
    when 'meme' then 'Paylaşımın'
    when 'creation' then 'Paylaşımın'
    else 'İçeriğin' end;
$$;
