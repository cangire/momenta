-- Bölüm yorumları: dizi / animede her bölümün kendi sohbeti. Yorumlar ortak `comments` tablosunda (dil denetimi,
-- şikâyet, cevap, beğeni, engelleme aynı yoldan); hedefin kimliği içerik + sezon + bölümden türetilir.
create or replace function episode_thread_id(p_media uuid, p_season int, p_episode int) returns uuid
language sql immutable parallel safe set search_path = public as $$
  select md5('episode:' || p_media::text || ':' || p_season::text || ':' || p_episode::text)::uuid;
$$;
revoke execute on function episode_thread_id(uuid, int, int) from public, anon;
grant execute on function episode_thread_id(uuid, int, int) to authenticated, service_role;

-- Satır, bölüme ilk yorum yazılırken açılır (community fonksiyonu).
create table if not exists episode_threads (
  id uuid primary key,
  media_id uuid not null references media_items (id) on delete cascade,
  season int not null check (season between 1 and 200),
  episode int not null check (episode between 1 and 5000),
  unique (media_id, season, episode),
  check (id = episode_thread_id(media_id, season, episode))
);
alter table episode_threads enable row level security;
create policy "bölüm sohbetleri okunabilir" on episode_threads for select to authenticated using (true);
revoke insert, update, delete, truncate on episode_threads from anon, authenticated;

alter table comments drop constraint if exists comments_target_type_check;
alter table comments add constraint comments_target_type_check
  check (target_type in ('creation', 'meme', 'library', 'post', 'episode'));

drop trigger if exists episode_threads_delete_comments on episode_threads;
create trigger episode_threads_delete_comments after delete on episode_threads
  for each row execute function delete_target_comments('episode');

-- Gizli hesabın bölüm yorumunu yalnızca kendisi ve takipçileri görür (eser yorumları gibi).
create policy "gizli hesabın bölüm yorumu" on comments as restrictive for select using (
  target_type <> 'episode'
  or user_id = auth.uid()
  or user_id not in (select id from profiles where is_private)
  or user_id in (select following_id from follows where follower_id = auth.uid())
);

create or replace function comment_link(p_type text, p_target uuid) returns text
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'creation' then '/creation/' || p_target
    when 'meme' then '/meme/' || p_target
    when 'post' then '/post/' || p_target
    when 'library' then (select '/activity?user=' || l.user_id || '&media=' || l.media_id from user_library l where l.id = p_target)
    when 'episode' then (select '/episode?media=' || e.media_id || '&season=' || e.season || '&episode=' || e.episode
                         from episode_threads e where e.id = p_target)
  end;
$$;

-- Bölümün sahibi yok: yalnızca cevap verilen kişiye haber gider. Bildirimde yorumun metni değil dizi ve bölüm yazar
-- (cevap, kişinin henüz izlemediği bir şeyi ele verebilir).
create or replace function on_episode_comment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare parent_author uuid; e episode_threads; title text; en boolean;
begin
  if new.parent_id is null then return new; end if;
  select user_id into parent_author from comments where id = new.parent_id;
  if parent_author is null or parent_author = new.user_id then return new; end if;
  select * into e from episode_threads where id = new.target_id;
  en := is_en(parent_author);
  select case when en then coalesce(m.metadata->'en'->>'title', m.title) else m.title end into title
  from media_items m where m.id = e.media_id;
  perform notify(parent_author, new.user_id, 'comment',
    display_name_of(new.user_id) || case when en then ' replied to your comment' else ' yorumuna cevap verdi' end,
    title || case when en then ' · S' || e.season || ' E' || e.episode else ' · S' || e.season || ' B' || e.episode end,
    comment_link('episode', new.target_id));
  return new;
end; $$;
revoke execute on function on_episode_comment_notify() from public, anon, authenticated;

drop trigger if exists comments_notify on comments;
create trigger comments_notify after insert on comments
  for each row when (new.target_type <> 'episode') execute function on_comment_notify();
drop trigger if exists episode_comments_notify on comments;
create trigger episode_comments_notify after insert on comments
  for each row when (new.target_type = 'episode') execute function on_episode_comment_notify();

-- Bölüm sayfası: sohbetin kimliği, içerik ve bakanın geldiği yer.
create or replace function episode_page(p_media uuid, p_season int, p_episode int)
returns table (id uuid, media_title text, media_type media_type, poster_url text, season_episodes jsonb,
               viewer_status library_status, viewer_season int, viewer_episode int)
language sql stable security invoker set search_path = public as $$
  select episode_thread_id(m.id, p_season, p_episode), loc_title(m.title, m.metadata), m.type,
         loc_poster(m.poster_url, m.metadata), m.metadata->'season_episodes',
         l.status, l.progress_season::int, l.progress_episode::int
  from media_items m
  left join user_library l on l.media_id = m.id and l.user_id = auth.uid()
  where m.id = p_media and m.type in ('tv', 'anime');
$$;
revoke execute on function episode_page(uuid, int, int) from public, anon;
grant execute on function episode_page(uuid, int, int) to authenticated;

-- Konuşulan bölümler ve yorum sayıları (görülebilen yorumlar: engellenenler sayılmaz).
create or replace function episode_talks(p_media uuid)
returns table (season int, episode int, n int)
language sql stable security invoker set search_path = public as $$
  select e.season, e.episode, count(*)::int
  from episode_threads e join comments c on c.target_type = 'episode' and c.target_id = e.id
  where e.media_id = p_media
  group by 1, 2 order by 1, 2;
$$;
revoke execute on function episode_talks(uuid) from public, anon;
grant execute on function episode_talks(uuid) to authenticated;
