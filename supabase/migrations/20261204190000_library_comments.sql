-- Akıştaki kütüphane hareketlerine yorum ("X izlemeye başladı", "bitirdi", puan): her kütüphane kaydına sabit bir
-- kimlik verilir, yorumlar mevcut `comments` tablosunda target_type = 'library' ile tutulur (dil denetimi, şikâyet,
-- silme aynı yoldan). Spoiler: içeriği bitirmemiş olana yorumlar "spoiler olabilir" diye kapalı gösterilir (istemci).
alter table user_library add column if not exists id uuid not null default gen_random_uuid();
create unique index if not exists user_library_id_key on user_library (id);

alter table comments drop constraint if exists comments_target_type_check;
alter table comments add constraint comments_target_type_check
  check (target_type in ('creation', 'meme', 'library'));

create trigger user_library_delete_comments after delete on user_library
  for each row execute function delete_target_comments('library');

-- Hareket sayfası: kaydın kimliği, sahibi, içerik, durum, yorum sayısı ve bakanın içeriği bitirip bitirmediği.
create or replace function library_activity(p_user uuid, p_media uuid)
returns table (
  id uuid, status library_status, rating smallint, progress_season smallint, progress_episode smallint,
  updated_at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text,
  comment_count int, viewer_done boolean
)
language sql stable set search_path = public as $$
  select l.id, l.status, l.rating, l.progress_season, l.progress_episode, l.updated_at,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata),
         (select count(*)::int from comments c where c.target_type = 'library' and c.target_id = l.id),
         exists (select 1 from user_library v where v.user_id = auth.uid() and v.media_id = l.media_id
                 and v.status = 'completed')
  from user_library l
  join profiles p on p.id = l.user_id
  join media_items m on m.id = l.media_id
  where l.user_id = p_user and l.media_id = p_media and not is_blocked_between(auth.uid(), l.user_id);
$$;
revoke all on function library_activity(uuid, uuid) from public, anon;
grant execute on function library_activity(uuid, uuid) to authenticated;

-- Akış kartlarındaki yorum sayıları (tek istekte).
create or replace function library_comment_counts(p_users uuid[], p_media uuid[])
returns table (user_id uuid, media_id uuid, n int)
language sql stable set search_path = public as $$
  select l.user_id, l.media_id,
         (select count(*)::int from comments c where c.target_type = 'library' and c.target_id = l.id)
  from unnest(p_users, p_media) as k(u, m)
  join user_library l on l.user_id = k.u and l.media_id = k.m;
$$;
revoke all on function library_comment_counts(uuid[], uuid[]) from public, anon;
grant execute on function library_comment_counts(uuid[], uuid[]) to authenticated;

create or replace function public.on_comment_notify()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare owner uuid; title text; link text; is_clip boolean; en boolean; lm uuid;
begin
  if new.target_type = 'creation' then
    select user_id, creations.title into owner, title from creations where id = new.target_id;
    link := '/creation/' || new.target_id;
    en := is_en(owner);
  elsif new.target_type = 'library' then
    select l.user_id, l.media_id into owner, lm from user_library l where l.id = new.target_id;
    select loc_title(m.title, m.metadata) into title from media_items m where m.id = lm;
    link := '/activity?user=' || owner || '&media=' || lm;
    en := is_en(owner);
  else
    select user_id, clip_youtube_id is not null or video_url is not null
      into owner, is_clip from memes where id = new.target_id;
    en := is_en(owner);
    title := case when en then case when is_clip then 'Your clip' else 'Your moment' end
                  else case when is_clip then 'Kesitin' else 'Anlığın' end end;
    link := '/meme/' || new.target_id;
  end if;
  if owner is null or owner = new.user_id then return new; end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case
      when en then case when new.is_critique then ' wrote a critique' else ' commented' end
      else case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end end,
    coalesce(title, '') || ': ' || new.body, link);
  return new;
end; $function$;
