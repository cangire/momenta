-- Sizden gelenler: çıkış tarihi + kütüphane / takvim. Her eserin bir media_items karşılığı olur; böylece
-- İzleyeceğim / Okuyacağım / Oynayacağım / Dinleyeceğim'e eklenebilir, çıkış günü takvimde görünür ve bildirim gelir.

alter table creations
  add column release_date date check (release_date between date '1950-01-01' and date '2100-01-01'),
  add column media_id uuid references media_items on delete set null;

create or replace function creation_media_type(k creation_kind) returns media_type
language sql immutable as $$
  select case k
    when 'article' then 'article'::media_type
    when 'film' then 'movie'::media_type
    when 'animation' then 'movie'::media_type
    when 'series' then 'tv'::media_type
    when 'game' then 'game'::media_type
    when 'music' then 'music'::media_type
  end;
$$;

-- Eser eklenince içerik kaydı ve (gelecekteyse) çıkış olayı.
create or replace function creation_to_media() returns trigger
language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  insert into media_items (type, title, year, poster_url, metadata)
  values (creation_media_type(new.kind), new.title,
          extract(year from coalesce(new.release_date, current_date))::int, new.cover_url,
          jsonb_build_object('creation_id', new.id, 'overview', left(new.description, 1000),
                             'release_date', new.release_date))
  returning id into mid;
  insert into external_ids (media_id, source, external_id) values (mid, 'momenta', new.id::text)
  on conflict do nothing;
  if new.release_date is not null and new.release_date >= current_date then
    insert into media_events (media_id, kind, event_date, label) values (mid, 'release', new.release_date, 'Çıkış')
    on conflict do nothing;
  end if;
  insert into media_event_checks (media_id, checked_at) values (mid, now()) on conflict (media_id) do nothing;
  new.media_id := mid;
  return new;
end; $$;
create trigger creations_to_media before insert on creations for each row execute function creation_to_media();

-- Eser silinince içerik kaydı da gider (kütüphanelerden ve takvimden düşer).
create or replace function creation_media_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.media_id is not null then delete from media_items where id = old.media_id; end if;
  return old;
end; $$;
create trigger creations_media_cleanup after delete on creations for each row execute function creation_media_cleanup();

-- Var olan eserler için içerik kaydı.
do $$
declare c creations; mid uuid;
begin
  for c in select * from creations where media_id is null loop
    insert into media_items (type, title, year, poster_url, metadata)
    values (creation_media_type(c.kind), c.title, extract(year from c.created_at)::int, c.cover_url,
            jsonb_build_object('creation_id', c.id, 'overview', left(c.description, 1000)))
    returning id into mid;
    insert into external_ids (media_id, source, external_id) values (mid, 'momenta', c.id::text) on conflict do nothing;
    update creations set media_id = mid where id = c.id;
  end loop;
end $$;

drop function creation_summaries(creation_kind, uuid, uuid, int, timestamptz);
create function creation_summaries(
  p_kind creation_kind default null, p_creation uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null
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
  order by c.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function creation_summaries(creation_kind, uuid, uuid, int, timestamptz) from public, anon;
grant execute on function creation_summaries(creation_kind, uuid, uuid, int, timestamptz) to authenticated;
