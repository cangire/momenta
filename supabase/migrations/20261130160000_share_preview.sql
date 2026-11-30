-- Paylaşılabilir bağlantılar: oturum açmamış ziyaretçiye (web sayfası) yalnızca herkese açık bilgiler. Profil,
-- herkese açık liste, eser, anlık / kesit. Gizli listeler, mesajlar, kütüphane ayrıntıları dönmez.
create or replace function share_preview(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if p_kind = 'user' then
    select jsonb_build_object(
      'kind', 'user', 'username', p.username, 'name', coalesce(p.display_name, p.username),
      'avatarUrl', p.avatar_url,
      'followers', (select count(*) from follows f where f.following_id = p.id),
      'library', (select count(*) from user_library l where l.user_id = p.id),
      'covers', coalesce((select jsonb_agg(x.poster_url) from (
        select m.poster_url from user_library l join media_items m on m.id = l.media_id
        where l.user_id = p.id and m.poster_url is not null and coalesce(l.rating, 0) >= 8
        order by l.updated_at desc limit 6) x), '[]'::jsonb)
    ) into r from profiles p where lower(p.username) = lower(p_id);
  elsif p_kind = 'list' then
    select jsonb_build_object(
      'kind', 'list', 'title', li.title, 'description', li.description, 'coverUrl', li.cover_url,
      'owner', coalesce(p.display_name, p.username), 'username', p.username,
      'count', (select count(*) from list_items i where i.list_id = li.id),
      'items', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'posterUrl', x.poster_url, 'type', x.type))
        from (select m.title, m.poster_url, m.type from list_items i join media_items m on m.id = i.media_id
              where i.list_id = li.id order by i.position limit 12) x), '[]'::jsonb)
    ) into r from lists li join profiles p on p.id = li.user_id
    where li.id::text = p_id and li.is_public;
  elsif p_kind = 'creation' then
    select jsonb_build_object(
      'kind', 'creation', 'title', c.title, 'creationKind', c.kind, 'description', left(c.description, 500),
      'coverUrl', c.cover_url, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'likes', (select count(*) from creation_likes k where k.creation_id = c.id)
    ) into r from creations c join profiles p on p.id = c.user_id where c.id::text = p_id;
  elsif p_kind = 'meme' then
    select jsonb_build_object(
      'kind', 'meme', 'imageUrl', x.image_url, 'aspect', x.aspect, 'topText', x.top_text,
      'bottomText', x.bottom_text, 'isClip', (x.clip_youtube_id is not null or x.video_url is not null),
      'hasSpoiler', x.has_spoiler, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'mediaTitle', m.title
    ) into r from memes x join profiles p on p.id = x.user_id left join media_items m on m.id = x.media_id
    where x.id::text = p_id;
  end if;
  return r;
end; $$;
revoke execute on function share_preview(text, text) from public;
grant execute on function share_preview(text, text) to anon, authenticated;
