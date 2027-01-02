-- Yarım kalmış ya da bitmiş diziye baştan başlayanın eski yeri saklanır: izlediği bölümler istatistikten düşmesin,
-- istediğinde geri dönebilsin, yeni bölüm bildirimi ve spoiler ona göre kalsın. Eski yere gelince kendiliğinden silinir.
alter table user_library
  add column if not exists kept_season smallint check (kept_season between 1 and 200),
  add column if not exists kept_episode smallint check (kept_episode between 0 and 5000);

create or replace function clear_kept_place() returns trigger
language plpgsql set search_path = public as $$
begin
  if array[coalesce(new.progress_season, 1)::int, coalesce(new.progress_episode, 0)::int]
     >= array[coalesce(new.kept_season, 1)::int, coalesce(new.kept_episode, 0)::int] then
    new.kept_season := null;
    new.kept_episode := null;
  end if;
  return new;
end; $$;
revoke execute on function clear_kept_place() from public, anon, authenticated;
drop trigger if exists user_library_kept_place on user_library;
create trigger user_library_kept_place before insert or update on user_library
  for each row when (new.kept_season is not null or new.kept_episode is not null) execute function clear_kept_place();

-- Yarıda kalmış seriye geri dönüp yeniden izlemek ("Yeniden mi izliyorsun?" → Evet). Ara yerde bir daha başa dönülürse
-- en ileri yer kalır. Yalnızca geri gidilir; bitirilmiş kayıt start_again'den geçer.
create or replace function restart_at(p_media uuid, p_season int, p_episode int) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update user_library
  set kept_season = coalesce(kept_season, progress_season, 1),
      kept_episode = coalesce(case when kept_season is null then progress_episode else kept_episode end, 0),
      updated_at = case when status = 'in_progress' then updated_at else now() end,
      status = 'in_progress',
      progress_season = p_season,
      progress_episode = p_episode
  where user_id = auth.uid() and media_id = p_media and status <> 'completed'
    and array[p_season, p_episode] < array[coalesce(progress_season, 1)::int, coalesce(progress_episode, 0)::int];
  if not found then raise exception 'Geri gidilecek kayıt yok'; end if;
end; $$;
revoke execute on function restart_at(uuid, int, int) from public, anon;
grant execute on function restart_at(uuid, int, int) to authenticated;

-- Bitirilmişe yeniden başlamak: fark, eski yerin saklanması. "Bitirdim" deyip bölüm işaretlememişte yer dizinin sonu.
create or replace function start_again(p_media uuid, p_season int, p_episode int) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update user_library l
  set past_finishes = array_append(l.past_finishes, l.finished_on),
      status = 'in_progress',
      kept_season = case when coalesce(l.progress_episode, 0) > 0 then coalesce(l.progress_season, 1) else e.season end,
      kept_episode = case when coalesce(l.progress_episode, 0) > 0 then l.progress_episode else e.episode end,
      progress_season = p_season,
      progress_episode = p_episode,
      updated_at = now()
  from (
    select case when x.s->>-1 ~ '^\d{1,4}$' then jsonb_array_length(x.s) end as season,
           case when x.s->>-1 ~ '^\d{1,4}$' then (x.s->>-1)::int end as episode
    from (select case when jsonb_typeof(m.metadata->'season_episodes') = 'array' then m.metadata->'season_episodes' end as s
          from media_items m where m.id = p_media) x
  ) e
  where l.user_id = auth.uid() and l.media_id = p_media and l.status = 'completed';
  if not found then raise exception 'Bitirilmiş kayıt yok'; end if;
end; $$;
revoke execute on function start_again(uuid, int, int) from public, anon;
grant execute on function start_again(uuid, int, int) to authenticated;

-- İstatistik, yıl özeti ve profil sayıları buradan beslenir. Tek fark: saklanan eski yer de "en ileri yer" sayılır.
create or replace function library_dedup(p_user uuid)
returns table (
  media_id uuid, type media_type, title text, poster_url text, genres text[], metadata jsonb,
  status library_status, rating smallint, owned boolean, playtime_minutes int, progress_episode int,
  updated_at timestamptz, progress_season int
)
language sql stable security invoker set search_path = public as $$
  with rows as (
    select l.*, m.type, m.title, m.poster_url, m.genres, m.metadata,
           m.type::text || ':' || lower(regexp_replace(m.title, '[^[:alnum:]]', '', 'g')) as k,
           case l.status when 'completed' then 4 when 'in_progress' then 3 when 'planned' then 2 else 1 end as rank
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = p_user
  ),
  merged as (
    select k,
           max(rank) as rank,
           max(rating) as rating,
           bool_or(owned) as owned,
           sum(coalesce(playtime_minutes, 0))::int as playtime,
           -- En ileri (sezon, bölüm) çifti; baştan başlayanda sakladığı eski yer.
           max(greatest(array[coalesce(progress_season, 1), coalesce(progress_episode, 0)],
                        array[coalesce(kept_season, 1), coalesce(kept_episode, 0)])) as prog
    from rows group by k
  )
  select distinct on (r.k)
         r.media_id, r.type, r.title, r.poster_url, r.genres, r.metadata,
         (case g.rank when 4 then 'completed' when 3 then 'in_progress' when 2 then 'planned' else 'dropped' end)::library_status,
         g.rating, g.owned, nullif(g.playtime, 0), g.prog[2], r.updated_at, g.prog[1]
  from rows r join merged g on g.k = r.k
  order by r.k, r.updated_at desc;
$$;

-- Bölüm sohbeti: yeniden izleyen daha önce geldiği yere kadar spoiler uyarısı görmez.
create or replace function episode_page(p_media uuid, p_season int, p_episode int)
returns table (id uuid, media_title text, media_type media_type, poster_url text, season_episodes jsonb,
               viewer_status library_status, viewer_season int, viewer_episode int)
language sql stable security invoker set search_path = public as $$
  select episode_thread_id(m.id, p_season, p_episode), loc_title(m.title, m.metadata), m.type,
         loc_poster(m.poster_url, m.metadata), m.metadata->'season_episodes',
         l.status, coalesce(l.kept_season, l.progress_season)::int,
         (case when l.kept_season is null then l.progress_episode else l.kept_episode end)::int
  from media_items m
  left join user_library l on l.media_id = m.id and l.user_id = auth.uid()
  where m.id = p_media and m.type in ('tv', 'anime');
$$;

-- Sezon başında duran ("3. sezon, başlamadın") önceki sezonları izlemiştir; eskiden sıfır bölüm sayılıyordu.
create or replace function progress_units(p_type media_type, p_status library_status, p_season int, p_episode int, p_meta jsonb)
returns int language sql immutable set search_path = public as $$
  select case
    when p_type in ('tv', 'anime') then
      case
        when coalesce(p_episode, 0) > 0 or (coalesce(p_season, 1) > 1 and p_status <> 'completed') then
          coalesce((
            select sum(case when x ~ '^\d+$' then x::int else 0 end)
            from jsonb_array_elements_text(case when jsonb_typeof(p_meta->'season_episodes') = 'array'
                                                then p_meta->'season_episodes' else '[]'::jsonb end)
                 with ordinality e(x, i)
            where i < coalesce(p_season, 1)), 0)::int + coalesce(p_episode, 0)
        when p_status = 'completed' and p_meta->>'episodes' ~ '^\d+$' then (p_meta->>'episodes')::int
        else 0
      end
    when p_type in ('manga', 'novel', 'comic') then
      case
        when coalesce(p_episode, 0) > 0 then p_episode
        when p_status = 'completed' then
          coalesce((select v::int from (select p_meta->>(case p_type when 'manga' then 'chapters' when 'novel' then 'volumes'
                                                     else 'issues' end) as v) q where v ~ '^\d+$'), 0)
        else 0
      end
    else 0
  end;
$$;
