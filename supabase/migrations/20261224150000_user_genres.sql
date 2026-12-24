-- Sevdiğin türler: yeni kullanıcı ilk girişte eser aramak yerine birkaç türe dokunur; öneriler, Sana özel ve kişi
-- önerileri ilk günden buna göre gelir. Yalnızca sahibi görür.
create table user_genres (
  user_id uuid not null references profiles (id) on delete cascade,
  type media_type not null,
  genre text not null check (char_length(genre) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (user_id, type, genre)
);
alter table user_genres enable row level security;
create policy "kendi türlerini okur" on user_genres for select to authenticated using (user_id = (select auth.uid()));
create policy "kendi türlerini ekler" on user_genres for insert to authenticated with check (user_id = (select auth.uid()));
create policy "kendi türlerini siler" on user_genres for delete to authenticated using (user_id = (select auth.uid()));
revoke all on user_genres from anon, authenticated;
grant select, insert, delete on user_genres to authenticated;

-- Seçimin tamamını tek seferde değiştirir.
create function set_my_genres(p_genres jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  if jsonb_typeof(p_genres) is distinct from 'array' or jsonb_array_length(p_genres) > 150 then
    raise exception 'Geçersiz tür listesi';
  end if;
  delete from user_genres where user_id = auth.uid();
  insert into user_genres (user_id, type, genre)
  select distinct auth.uid(), (x->>'type')::media_type, x->>'genre' from jsonb_array_elements(p_genres) x;
end;
$$;
revoke execute on function set_my_genres(jsonb) from public, anon;
grant execute on function set_my_genres(jsonb) to authenticated;

-- Hesabı sıfırla: seçilen türler de silinir.
create or replace function reset_my_account()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n_library int; n_reviews int; n_memes int; n_creations int; n_lists int;
begin
  if uid is null then raise exception 'Giriş gerekli'; end if;
  delete from review_likes where user_id = uid;
  delete from review_replies where user_id = uid;
  delete from reviews where user_id = uid;
  get diagnostics n_reviews = row_count;
  delete from user_library where user_id = uid;
  get diagnostics n_library = row_count;
  delete from meme_likes where user_id = uid;
  delete from meme_stars where user_id = uid;
  delete from memes where user_id = uid;
  get diagnostics n_memes = row_count;
  delete from creation_likes where user_id = uid;
  delete from comments where user_id = uid;
  delete from creations where user_id = uid;
  get diagnostics n_creations = row_count;
  delete from list_likes where user_id = uid;
  delete from lists where user_id = uid;
  get diagnostics n_lists = row_count;
  delete from user_genres where user_id = uid;
  delete from suggestion_cache where user_id = uid;
  delete from assistant_cache where user_id = uid;
  return jsonb_build_object('library', n_library, 'reviews', n_reviews, 'memes', n_memes,
                            'creations', n_creations, 'lists', n_lists);
end; $$;

-- Kişi önerileri: seçtiğim türler, o türde kütüphanesi olanlarla eşleşir.
create or replace function suggest_people(p_limit int default 10)
returns table (id uuid, username text, display_name text, avatar_url text, common int, followers int, reason jsonb)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  mine_all as (select l.media_id from user_library l where l.user_id = (select uid from me)),
  cand as (
    select p.id, p.username, p.display_name, p.avatar_url,
      (select count(*) from user_library l join mine_all m on m.media_id = l.media_id where l.user_id = p.id)::int as common,
      (select count(*) from follows f where f.following_id = p.id)::int as followers,
      (select count(*) from user_library l where l.user_id = p.id)::int as lib
    from profiles p
    where (select uid from me) is not null
      and p.id <> (select uid from me)
      and not p.is_private
      and p.username is not null
      and not is_blocked_between((select uid from me), p.id)
      and not exists (select 1 from mutes x where x.muter_id = (select uid from me) and x.muted_id = p.id)
      and not exists (select 1 from follows f where f.follower_id = (select uid from me) and f.following_id = p.id)
      and not exists (select 1 from follow_requests r
                      where r.requester_id = (select uid from me) and r.target_id = p.id)
  ),
  -- Benzerlik ayrıntısı yalnızca ilk 200 aday için hesaplanır (hesap sayısı artınca da hızlı kalsın).
  pool as materialized (
    select * from cand c where c.lib > 0
    order by c.common desc, c.followers desc, c.lib desc, c.username limit 200
  ),
  items as materialized (
    select l.user_id, l.media_id, l.updated_at, l.status = 'in_progress' as now, m.type::text as type,
      m.title, m.metadata, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.status <> 'dropped'
      and m.type::text in ('movie', 'tv', 'anime', 'manga', 'novel', 'comic', 'game', 'music')
      and (l.user_id = (select uid from me) or l.user_id in (select pool.id from pool))
  ),
  titles as (
    select distinct on (t.user_id) t.user_id,
      jsonb_build_object('kind', 'title', 'type', t.type, 'value', loc_title(t.title, t.metadata),
                         'now', t.now and i.now) as r
    from items t join items i on i.media_id = t.media_id and i.user_id = (select uid from me)
    where t.user_id <> (select uid from me)
    order by t.user_id, (t.now and i.now) desc,
      (select count(*) from user_library x where x.media_id = t.media_id), t.updated_at desc, t.media_id
  ),
  artist_of as (
    select distinct on (s.user_id, lower(a)) s.user_id, lower(a) as key, a as name
    from items s
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(s.metadata->'artists') = 'array' then s.metadata->'artists' else '[]'::jsonb end) a
    where s.type = 'music'
    order by s.user_id, lower(a), a
  ),
  artists as (
    select t.user_id, count(*) as n, min(t.name) as name
    from artist_of t join artist_of i on i.key = t.key and i.user_id = (select uid from me)
    where t.user_id <> (select uid from me)
    group by t.user_id
  ),
  genre_lib as (
    select s.user_id, s.type, g, count(*) as n
    from items s cross join lateral unnest(s.genres) g
    where g not in ('Albüm', 'Şarkı', 'Single', 'EP', 'Müzik', 'TV Filmi', 'Erken Erişim', 'Yetişkin', 'Erotik', 'Ecchi',
                    'Hentai')
    group by 1, 2, 3 having count(*) >= 2
  ),
  -- Benim tarafımda ilk girişte seçtiğim türler de sayılır. Karşıdakinin seçimi kullanılmaz: o seçim herkese açık değil,
  -- "Aynı tür" yazınca açığa çıkardı.
  genre_of as (
    select * from genre_lib
    union all
    select x.user_id, x.type::text, x.genre, 2 from user_genres x
    where x.user_id = (select uid from me)
      and not exists (select 1 from genre_lib l where l.user_id = x.user_id and l.type = x.type::text and l.g = x.genre)
  ),
  genres as (
    select t.user_id, count(*) as n,
      (array_agg(jsonb_build_object('kind', 'genre', 'type', t.type, 'value', t.g)
                 order by least(t.n, i.n) desc, t.g, t.type))[1] as r
    from genre_of t join genre_of i on i.type = t.type and i.g = t.g and i.user_id = (select uid from me)
    where t.user_id <> (select uid from me)
    group by t.user_id
  )
  select c.id, c.username, c.display_name, c.avatar_url, c.common, c.followers,
    coalesce(t.r,
      case when a.name is not null then jsonb_build_object('kind', 'artist', 'type', 'music', 'value', a.name) end,
      g.r) as reason
  from pool c
  left join titles t on t.user_id = c.id
  left join artists a on a.user_id = c.id
  left join genres g on g.user_id = c.id
  -- Ortak içerik en güçlü işaret; sanatçı ve tür üçten fazlaysa daha çok puan getirmez.
  order by c.common * 3 + least(coalesce(a.n, 0), 3) * 2 + least(coalesce(g.n, 0), 3) desc,
    c.followers desc, c.lib desc, c.username
  limit least(greatest(coalesce(p_limit, 10), 1), 20);
$$;

-- Sana özel: seçilen türler sevilen türlere eklenir.
create or replace function for_you_feed(p_limit integer default 30, p_offset integer default 0, p_posts boolean default false)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text, status library_status,
  rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer,
  list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind, reason text, post_id uuid
)
language sql stable set search_path = public as $$
  with me as (select auth.uid() as id),
  excluded as (
    select (select id from me) as id
    union select b.blocked_id from blocks b where b.blocker_id = (select id from me)
    union select mu.muted_id from mutes mu where mu.muter_id = (select id from me)
  ),
  followed as (
    select f.following_id as id from follows f where f.follower_id = (select id from me)
  ),
  mine as (
    select l.media_id, (coalesce(l.rating, 0) >= 7 or l.status = 'completed') as liked,
           -- Yeni kullanıcının listesi çoğunlukla "Sonra": o da ilgi sayılır; bırakılan ve düşük puanlı sayılmaz.
           (l.status <> 'dropped' and coalesce(l.rating, 7) >= 6) as interest
    from user_library l where l.user_id = (select id from me)
  ),
  mine_items as materialized (
    select m.type, m.genres, m.metadata->'artists' as artists
    from mine join media_items m on m.id = mine.media_id where mine.interest
  ),
  -- Her içerik türünde en sevdiğin üç tür (korku filmi seven korku oyunu sevmeyebilir; büyük oyun kütüphanesi diğer
  -- türleri bastırmasın).
  my_genres as materialized (
    select r.type, r.g from (
    select s.type, g, row_number() over (partition by s.type order by count(*) desc, g) as nth from mine_items s cross join lateral unnest(s.genres) g
    where s.type::text in ('movie', 'tv', 'anime', 'manga', 'novel', 'comic', 'game', 'music')
      and g not in ('Albüm', 'Şarkı', 'Single', 'EP', 'Müzik', 'TV Filmi', 'Erken Erişim', 'Yetişkin', 'Erotik',
                    'Ecchi', 'Hentai')
    group by s.type, g having count(*) >= 2
    ) r where r.nth <= 3
    union
    select x.type, x.genre from user_genres x where x.user_id = (select id from me)
  ),
  my_artists as materialized (
    select distinct lower(a) as key
    from mine_items s cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(s.artists) = 'array' then s.artists else '[]'::jsonb end) a
    where s.type = 'music'
  ),
  neighbours as (
    select o.user_id, count(*) as overlap
    from user_library o
    join mine m on m.media_id = o.media_id and m.liked
    where (coalesce(o.rating, 0) >= 7 or o.status = 'completed')
      and o.user_id not in (select id from excluded)
    group by o.user_id
    having count(*) >= 2
    order by count(*) desc
    limit 200
  ),
  items as (
    select 'review'::text as kind, r.created_at as at, r.user_id, r.media_id, null::library_status as status,
           null::smallint as rating, r.body, r.has_spoiler, null::uuid as list_id, null::uuid as meme_id,
           null::uuid as creation_id, null::uuid as post_id
    from reviews r
    where r.created_at > now() - interval '180 days' and r.user_id not in (select id from excluded)
    union all
    select 'library', l.updated_at, l.user_id, l.media_id, l.status, l.rating, null, null, null, null, null, null
    from user_library l
    where l.updated_at > now() - interval '180 days' and l.rating >= 8 and l.source = 'manual'
      and l.user_id not in (select id from excluded)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null, null
    from lists li
    where li.is_public and li.created_at > now() - interval '180 days'
      and li.user_id not in (select id from excluded)
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null, null
    from memes x
    where x.created_at > now() - interval '180 days' and x.user_id not in (select id from excluded)
    union all
    select 'creation', c.created_at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id, null
    from creations c
    where c.created_at > now() - interval '180 days' and c.user_id not in (select id from excluded)
    union all
    select 'post', g.created_at, g.user_id, g.media_id, null, null, g.body, g.has_spoiler, null, null, null, g.id
    from posts g
    where p_posts and g.created_at > now() - interval '180 days' and g.user_id not in (select id from excluded)
  ),
  -- İçeriğin sana uyan yanı: dinlediğin sanatçı ya da sevdiğin tür.
  matched as (
    select i.*,
           (select a from jsonb_array_elements_text(
              case when m.type = 'music' and jsonb_typeof(m.metadata->'artists') = 'array'
                   then m.metadata->'artists' else '[]'::jsonb end) a
            where lower(a) in (select key from my_artists) limit 1) as artist,
           (select g.g from my_genres g where g.type = m.type and g.g = any (m.genres) order by g.g limit 1) as genre
    from items i left join media_items m on m.id = i.media_id
  ),
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + case when i.artist is not null then 1.2 when i.genre is not null then 0.8 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.user_id in (select id from followed) then 1.5 else 0 end
                + case when i.kind in ('review', 'meme', 'creation', 'post') then 0.5 else 0 end) as score
    from matched i
    left join neighbours n on n.user_id = i.user_id
  ),
  capped as (
    select s.*, row_number() over (partition by s.user_id order by s.score desc) as nth from scored s
  )
  select c.kind, c.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), c.status, c.rating, c.body, c.has_spoiler,
         c.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = c.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(q.poster_url order by q.position) from (
           select loc_poster(mm.poster_url, mm.metadata) as poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = c.list_id and loc_poster(mm.poster_url, mm.metadata) is not null order by x.position limit 4) q), '{}') end,
         me2.id, me2.image_url, me2.aspect, me2.top_text, me2.bottom_text,
         cr.id, cr.kind,
         case when c.user_id in (select id from followed) then null
              when c.in_mine then case when ui_lang() = 'en' then 'In your library too' else 'Kütüphanende de var' end
              when c.artist is not null then
                case when ui_lang() = 'en' then 'You listen to ' || c.artist else 'Dinlediğin sanatçı: ' || c.artist end
              -- Tür adları katalogda Türkçe: İngilizcede adı yazılmaz.
              when c.genre is not null then
                case when ui_lang() = 'en' then 'A genre you like' else 'Sevdiğin türden: ' || c.genre end
              when c.overlap is not null then
                case when ui_lang() = 'en' then 'You have similar taste' else 'Zevkiniz benziyor' end
              when ui_lang() = 'en' then 'New in the community'
              else 'Toplulukta yeni' end,
         c.post_id
  from capped c
  join profiles p on p.id = c.user_id
  left join media_items m on m.id = c.media_id
  left join lists li on li.id = c.list_id
  left join memes me2 on me2.id = c.meme_id
  left join creations cr on cr.id = c.creation_id
  where c.nth <= 8 and not is_blocked_between(auth.uid(), c.user_id) and (m.id is not null or c.kind in ('meme', 'post'))
  order by c.score desc, c.at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0);
$$;
