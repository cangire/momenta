-- Aynı sahne memeleri: meme_summaries sahneyi de döner ve sahneye göre süzülebilir (kendi videonla yapılan memeler
-- bir içeriğe bağlı olmadığı için istemcide süzmek yetmiyordu).
drop function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text);
create function meme_summaries(
  p_media uuid default null, p_meme uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null, p_popular boolean default false,
  p_query text default null, p_scene text default null
)
returns table (
  id uuid, created_at timestamptz, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text,
  like_count int, liked_by_me boolean, comment_count int, scene text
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
         b.scene
  from base b
  join profiles p on p.id = b.user_id
  left join media_items m on m.id = b.media_id
  order by case when p_popular then b.likes + 2 * b.comments_n else 0 end desc, b.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text, text) from public, anon;
grant execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text, text) to authenticated;

create index if not exists memes_scene_idx on memes (scene) where scene is not null;

-- Önceden kendi videoyla yapılmış memeler (kaynak kimliği yoktu): aynı kişinin, süresi ve boyutu neredeyse aynı
-- videoları tek sahne sayılır (iOS her seçişte videoyu yeniden kodladığı için dosyalar birebir aynı değil).
with own as (
  select m.id, m.user_id, (o.metadata->>'size')::bigint as size
  from memes m
  join storage.objects o on o.bucket_id = 'memes' and m.video_url like '%/' || o.name
  where m.video_url is not null and m.scene is null
),
anchor as (
  select a.id, (
    select b.id from own b
    where b.user_id = a.user_id and abs(b.size - a.size) <= greatest(a.size, b.size) * 0.01
    order by b.size, b.id limit 1
  ) as first_id
  from own a
)
update memes m set scene = 'own:' || m.user_id || ':' || anchor.first_id
from anchor where anchor.id = m.id;
