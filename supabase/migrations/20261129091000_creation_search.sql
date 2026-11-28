-- Kitap eserleri kütüphanede kitap olarak; Sizden gelenler'de arama (başlık, açıklama, üretici; memelerde yazı ve içerik adı).
create or replace function creation_media_type(k creation_kind) returns media_type
language sql immutable as $$
  select case k
    when 'article' then 'article'::media_type
    when 'film' then 'movie'::media_type
    when 'animation' then 'movie'::media_type
    when 'series' then 'tv'::media_type
    when 'game' then 'game'::media_type
    when 'music' then 'music'::media_type
    when 'book' then 'book'::media_type
  end;
$$;

drop function creation_summaries(creation_kind, uuid, uuid, int, timestamptz);
create function creation_summaries(
  p_kind creation_kind default null, p_creation uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null, p_query text default null
)
returns table (
  id uuid, created_at timestamptz, kind creation_kind, title text, description text, body text,
  cover_url text, link_url text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  like_count int, liked_by_me boolean, comment_count int, critique_count int,
  release_date date, media_id uuid, my_status library_status
)
language sql stable security invoker set search_path = public as $$
  select c.id, c.created_at, c.kind, c.title, c.description,
         case when p_creation is not null then c.body else left(c.body, 300) end,
         c.cover_url, c.link_url, c.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         (select count(*)::int from creation_likes k where k.creation_id = c.id),
         exists (select 1 from creation_likes k where k.creation_id = c.id and k.user_id = auth.uid()),
         (select count(*)::int from comments x where x.target_type = 'creation' and x.target_id = c.id),
         (select count(*)::int from comments x where x.target_type = 'creation' and x.target_id = c.id and x.is_critique),
         c.release_date, c.media_id,
         (select l.status from user_library l where l.user_id = auth.uid() and l.media_id = c.media_id)
  from creations c
  join profiles p on p.id = c.user_id
  where (p_kind is null or c.kind = p_kind)
    and (p_creation is null or c.id = p_creation)
    and (p_user is null or c.user_id = p_user)
    and (p_before is null or c.created_at < p_before)
    and (p_query is null or c.title ilike '%' || p_query || '%' or c.description ilike '%' || p_query || '%'
         or p.username ilike '%' || p_query || '%' or p.display_name ilike '%' || p_query || '%')
  order by c.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function creation_summaries(creation_kind, uuid, uuid, int, timestamptz, text) from public, anon;
grant execute on function creation_summaries(creation_kind, uuid, uuid, int, timestamptz, text) to authenticated;

drop function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean);
create function meme_summaries(
  p_media uuid default null, p_meme uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null, p_popular boolean default false,
  p_query text default null
)
returns table (
  id uuid, created_at timestamptz, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text,
  like_count int, liked_by_me boolean, comment_count int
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
      and (p_before is null or x.created_at < p_before)
      and (p_query is null or x.top_text ilike '%' || p_query || '%' or x.bottom_text ilike '%' || p_query || '%'
           or exists (select 1 from media_items mi where mi.id = x.media_id and mi.title ilike '%' || p_query || '%'))
  )
  select b.id, b.created_at, b.image_url, b.aspect, b.top_text, b.bottom_text, b.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title,
         b.likes,
         exists (select 1 from meme_likes k where k.meme_id = b.id and k.user_id = auth.uid()),
         b.comments_n
  from base b
  join profiles p on p.id = b.user_id
  left join media_items m on m.id = b.media_id
  order by case when p_popular then b.likes + 2 * b.comments_n else 0 end desc, b.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text) from public, anon;
grant execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz, boolean, text) to authenticated;
