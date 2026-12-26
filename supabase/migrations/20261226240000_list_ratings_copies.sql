-- Listeyi puanlama ve kendine aktarma; yıl özetinde beğenilen listeler.
-- * Puanı yalnızca veren görür; başkalarına ortalama, en az 3 puan olunca görünür (tek puandan kişi anlaşılmasın).
-- * Kopya gizli açılır; içerik ve sıra gelir, sahibinin yazdığı açıklama ve notlar gelmez. Sonradan ayrı yaşar.

create table list_ratings (
  list_id uuid not null references lists on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  rating smallint not null check (rating between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index on list_ratings (user_id, created_at);
alter table list_ratings enable row level security;
-- Yazma yalnızca rate_list ile.
create policy "kendi liste puanını gör" on list_ratings for select using (user_id = auth.uid());

alter table lists add column copied_from uuid references lists on delete set null;
create index on lists (copied_from) where copied_from is not null;

-- p_rating boşsa puan silinir.
create or replace function rate_list(p_list uuid, p_rating int) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not can_see_list(p_list) or owns_list(p_list) then raise exception 'list_not_found'; end if;
  if p_rating is null then
    delete from list_ratings where list_id = p_list and user_id = me;
  else
    insert into list_ratings (list_id, user_id, rating) values (p_list, me, p_rating)
    on conflict (list_id, user_id) do update set rating = excluded.rating;
  end if;
end; $$;
revoke execute on function rate_list(uuid, int) from public, anon;
grant execute on function rate_list(uuid, int) to authenticated;

-- Liste sayfasının ekleri: puanım, ortalama, bendeki kopyası; kopyaysa kaynağı (hâlâ görebiliyorsam).
create or replace function list_extras(p_list uuid)
returns table (my_rating int, avg_rating numeric, rating_count int, my_copy uuid, source_id uuid, source_title text, source_owner text)
language sql stable security definer set search_path = public as $$
  select (select r.rating::int from list_ratings r where r.list_id = l.id and r.user_id = auth.uid()),
         case when s.n >= 3 then s.a end, case when s.n >= 3 then s.n else 0 end,
         (select c.id from lists c where c.copied_from = l.id and c.user_id = auth.uid() order by c.created_at limit 1),
         o.id, o.title, coalesce(p.display_name, p.username)
  from lists l
  cross join lateral (select count(*)::int as n, round(avg(rating), 1) as a from list_ratings where list_id = l.id) s
  left join lists o on o.id = l.copied_from and can_see_list(o.id)
  left join profiles p on p.id = o.user_id
  where l.id = p_list and can_see_list(l.id);
$$;
revoke execute on function list_extras(uuid) from public, anon;
grant execute on function list_extras(uuid) to authenticated;

-- Hız sınırı: kopyalanan öğeler "tek tek ekleme" sayılmaz (kopya sayısını lists sınırı tutar). Gerisi aynı.
create or replace function write_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or is_admin() then
    return new;
  end if;
  if tg_table_name = 'list_items' and current_setting('momenta.copying_list', true) = 'on' then
    return new;
  end if;
  if not hit_rate_limit(v_uid, 'w:' || tg_table_name, tg_argv[0]::int, tg_argv[1]::int) then
    raise exception 'rate_limited' using errcode = 'P0001', hint = tg_table_name;
  end if;
  return new;
end;
$$;

-- Zaten aktardıysam yenisi açılmaz, bendeki döner.
create or replace function copy_list(p_list uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  copy uuid;
begin
  if me is null or not can_see_list(p_list) or owns_list(p_list) then raise exception 'list_not_found'; end if;
  select id into copy from lists where copied_from = p_list and user_id = me order by created_at limit 1;
  if copy is not null then return copy; end if;
  insert into lists (user_id, title, is_public, copied_from) select me, title, false, id from lists where id = p_list
  returning id into copy;
  perform set_config('momenta.copying_list', 'on', true);
  insert into list_items (list_id, media_id, position)
  select copy, media_id, row_number() over (order by position, added_at) - 1 from list_items where list_id = p_list;
  perform set_config('momenta.copying_list', '', true);
  return copy;
end; $$;
revoke execute on function copy_list(uuid) from public, anon;
grant execute on function copy_list(uuid) to authenticated;

-- Yıl özeti: o yıl beğendiğim ya da 7 ve üstü puan verdiğim, hâlâ görebildiğim listeler. Yıl sınırı özetteki gibi UTC.
create or replace function my_liked_lists(p_year int)
returns table (id uuid, title text, owner text, rating int, item_count int, covers text[])
language sql stable security definer set search_path = public as $$
  with mine as (
    select list_id, max(rating) as rating, max(at) as at from (
      select k.list_id, null::int as rating, k.created_at as at from list_likes k where k.user_id = auth.uid()
      union all
      select r.list_id, r.rating::int, r.created_at from list_ratings r where r.user_id = auth.uid() and r.rating >= 7
    ) x
    where at >= make_timestamptz(p_year, 1, 1, 0, 0, 0, 'UTC') and at < make_timestamptz(p_year + 1, 1, 1, 0, 0, 0, 'UTC')
    group by list_id
  )
  select l.id, l.title, coalesce(p.display_name, p.username), m.rating,
         (select count(*)::int from list_items i where i.list_id = l.id),
         case when l.cover_url is not null then array[l.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(mi.poster_url, mi.metadata) as poster_url, i.position from list_items i join media_items mi on mi.id = i.media_id
           where i.list_id = l.id and loc_poster(mi.poster_url, mi.metadata) is not null order by i.position limit 4) c), '{}') end
  from mine m
  join lists l on l.id = m.list_id and l.user_id <> auth.uid()
  join profiles p on p.id = l.user_id
  where can_see_list(l.id)
  order by m.rating desc nulls last, m.at desc
  limit 5;
$$;
revoke execute on function my_liked_lists(int) from public, anon;
grant execute on function my_liked_lists(int) to authenticated;

-- Hesabı sıfırlayınca liste puanları da gider (gerisi aynı).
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
  delete from list_ratings where user_id = uid;
  delete from lists where user_id = uid;
  get diagnostics n_lists = row_count;
  delete from user_genres where user_id = uid;
  delete from suggestion_cache where user_id = uid;
  delete from assistant_cache where user_id = uid;
  return jsonb_build_object('library', n_library, 'reviews', n_reviews, 'memes', n_memes,
                            'creations', n_creations, 'lists', n_lists);
end; $$;
