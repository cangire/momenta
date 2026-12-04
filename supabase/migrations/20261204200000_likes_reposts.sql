-- Akışta beğeni ve yeniden gönderi.
-- * Kütüphane hareketlerine ("izlemeye başladı", "bitirdi") beğeni: library_likes. Anlık / kesit, eser ve yorumların
--   beğenileri zaten var (meme_likes, creation_likes, review_likes); akış kartı onları kullanır.
-- * Yeniden gönderi: anlık / kesit, eser, yorum, liste ve kütüphane hareketi yeniden gönderilebilir. Takip ettiğin biri
--   yeniden gönderince, asıl paylaşanı takip etmiyorsan akışında onun üzerinden görürsün; aynı gönderi birden çok kez
--   gösterilmez, üstünde "X ve N kişi yeniden gönderdi" yazar (istemci birleştirir).

create table if not exists library_likes (
  library_id uuid not null references user_library(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (library_id, user_id)
);
alter table library_likes enable row level security;
create policy "beğeniler görünür" on library_likes for select using (not is_blocked_between(auth.uid(), user_id));

create table if not exists reposts (
  user_id uuid not null references profiles(id) on delete cascade,
  target_type text not null check (target_type in ('library', 'review', 'meme', 'creation', 'list')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, target_type, target_id)
);
create index if not exists reposts_target on reposts (target_type, target_id);
create index if not exists reposts_user_at on reposts (user_id, created_at desc);
alter table reposts enable row level security;
create policy "yeniden gönderiler görünür" on reposts for select using (not is_blocked_between(auth.uid(), user_id));

-- Hedefi çöz: kütüphane hareketi ve yorum, kimlik ya da (kişi, içerik) ile; diğerleri kimlikle. Sahibini de döndürür.
create or replace function post_target(p_type text, p_id uuid, p_user uuid, p_media uuid)
returns table (id uuid, owner uuid)
language sql stable security definer set search_path = public as $$
  select l.id, l.user_id from user_library l
  where p_type = 'library' and ((p_id is not null and l.id = p_id) or (p_id is null and l.user_id = p_user and l.media_id = p_media))
  union all
  select r.id, r.user_id from reviews r
  where p_type = 'review' and ((p_id is not null and r.id = p_id) or (p_id is null and r.user_id = p_user and r.media_id = p_media))
  union all
  select x.id, x.user_id from memes x where p_type = 'meme' and x.id = p_id
  union all
  select c.id, c.user_id from creations c where p_type = 'creation' and c.id = p_id
  union all
  select li.id, li.user_id from lists li where p_type = 'list' and li.id = p_id and li.is_public
  limit 1;
$$;
revoke all on function post_target(text, uuid, uuid, uuid) from public, anon, authenticated;

-- Akış kartından beğen / geri al: kütüphane hareketi yeni tabloda; yorum, anlık / kesit, eser mevcut beğeni
-- tablolarında (onların bildirim tetikleyicileri çalışır). Listelerde beğeni yok.
create or replace function set_post_like(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if p_on and is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if p_type = 'library' then
    if not p_on then
      delete from library_likes where library_id = tg.id and user_id = me;
      return;
    end if;
    insert into library_likes (library_id, user_id) values (tg.id, me) on conflict do nothing;
    if found then
      perform notify(tg.owner, me, 'like',
        display_name_of(me) || case when is_en(tg.owner) then ' liked your activity' else ' hareketini beğendi' end,
        (select loc_title(m.title, m.metadata) from user_library l join media_items m on m.id = l.media_id where l.id = tg.id),
        '/activity?user=' || tg.owner || '&media=' || (select media_id from user_library where id = tg.id));
    end if;
  elsif p_type = 'review' then
    if p_on then insert into review_likes (review_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from review_likes where review_id = tg.id and user_id = me; end if;
  elsif p_type = 'meme' then
    if p_on then insert into meme_likes (meme_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from meme_likes where meme_id = tg.id and user_id = me; end if;
  elsif p_type = 'creation' then
    if p_on then insert into creation_likes (creation_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from creation_likes where creation_id = tg.id and user_id = me; end if;
  else
    raise exception 'Beğenilemez';
  end if;
end; $$;
revoke all on function set_post_like(text, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function set_post_like(text, uuid, uuid, uuid, boolean) to authenticated;

-- Yeniden gönder / geri al. Kendi gönderini yeniden gönderemezsin.
create or replace function set_repost(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if not p_on then
    delete from reposts where user_id = me and target_type = p_type and target_id = tg.id;
    return;
  end if;
  if tg.owner = me then raise exception 'Kendi gönderini yeniden gönderemezsin'; end if;
  if is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if (select count(*) from reposts where user_id = me and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Çok hızlı; biraz sonra tekrar dene';
  end if;
  insert into reposts (user_id, target_type, target_id) values (me, p_type, tg.id) on conflict do nothing;
  if found then
    perform notify(tg.owner, me, 'repost',
      display_name_of(me) || case when is_en(tg.owner) then ' reposted your post' else ' gönderini yeniden gönderdi' end,
      null,
      case p_type
        when 'meme' then '/meme/' || tg.id
        when 'creation' then '/creation/' || tg.id
        when 'list' then '/list/' || tg.id
        else '/activity?user=' || tg.owner || '&media=' || coalesce(p_media,
          (select media_id from user_library where id = tg.id), (select media_id from reviews where id = tg.id))
      end);
  end if;
end; $$;
revoke all on function set_repost(text, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function set_repost(text, uuid, uuid, uuid, boolean) to authenticated;

-- Akış kartlarının sayıları tek istekte. Girdi: [{k, t, id?, u?, m?}] (k: istemcinin anahtarı).
create or replace function feed_stats(p_items jsonb)
returns table (k text, likes int, liked boolean, reposts int, reposted boolean)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 200
  ),
  tg as (
    select r.k, r.t, x.id from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
  )
  select tg.k,
         case tg.t
           when 'library' then (select count(*)::int from library_likes l where l.library_id = tg.id)
           when 'review' then (select count(*)::int from review_likes l where l.review_id = tg.id)
           when 'meme' then (select count(*)::int from meme_likes l where l.meme_id = tg.id)
           when 'creation' then (select count(*)::int from creation_likes l where l.creation_id = tg.id)
           else 0 end,
         case tg.t
           when 'library' then exists (select 1 from library_likes l where l.library_id = tg.id and l.user_id = auth.uid())
           when 'review' then exists (select 1 from review_likes l where l.review_id = tg.id and l.user_id = auth.uid())
           when 'meme' then exists (select 1 from meme_likes l where l.meme_id = tg.id and l.user_id = auth.uid())
           when 'creation' then exists (select 1 from creation_likes l where l.creation_id = tg.id and l.user_id = auth.uid())
           else false end,
         (select count(*)::int from reposts p where p.target_type = tg.t and p.target_id = tg.id),
         exists (select 1 from reposts p where p.target_type = tg.t and p.target_id = tg.id and p.user_id = auth.uid())
  from tg;
$$;
revoke all on function feed_stats(jsonb) from public, anon;
grant execute on function feed_stats(jsonb) to authenticated;

-- Takip ettiklerinin yeniden gönderdikleri (akış satırı biçiminde + kimler gönderdi). Sessize alınan / engellenen
-- yeniden gönderenler ve asıl paylaşanlar hariç; kendi gönderilerin hariç.
create or replace function feed_reposts(p_limit integer default 30, p_before timestamptz default null)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text, status library_status,
  rating smallint, body text, has_spoiler boolean, list_id uuid, list_title text, list_count integer,
  list_covers text[], meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  creation_id uuid, creation_kind creation_kind, repost_count integer, reposters text[]
)
language sql stable set search_path = public as $$
  with following as (
    select f.following_id as id from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = f.following_id)
  ),
  rp as (
    select p.target_type, p.target_id, max(p.created_at) as at, count(*)::int as n,
           (array_agg(coalesce(pr.display_name, pr.username) order by p.created_at desc))[1:2] as names
    from reposts p join profiles pr on pr.id = p.user_id
    where p.user_id in (select id from following) and (p_before is null or p.created_at < p_before)
    group by p.target_type, p.target_id
    order by max(p.created_at) desc
    limit least(p_limit, 100)
  ),
  items as (
    select 'library'::text as kind, rp.at, l.user_id, l.media_id, l.status, l.rating, null::text as body,
           null::boolean as has_spoiler, null::uuid as list_id, null::uuid as meme_id, null::uuid as creation_id, rp.n, rp.names
    from rp join user_library l on rp.target_type = 'library' and l.id = rp.target_id
    union all
    select 'review', rp.at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null, null, null, rp.n, rp.names
    from rp join reviews r on rp.target_type = 'review' and r.id = rp.target_id
    union all
    select 'list', rp.at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null, null, rp.n, rp.names
    from rp join lists li on rp.target_type = 'list' and li.id = rp.target_id and li.is_public
    union all
    select 'meme', rp.at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id, null, rp.n, rp.names
    from rp join memes x on rp.target_type = 'meme' and x.id = rp.target_id
    union all
    select 'creation', rp.at, c.user_id, c.media_id, null, null, c.description, c.has_spoiler, null, null, c.id, rp.n, rp.names
    from rp join creations c on rp.target_type = 'creation' and c.id = rp.target_id
  )
  select i.kind, i.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, loc_title(m.title, m.metadata), loc_poster(m.poster_url, m.metadata), i.status, i.rating, i.body, i.has_spoiler,
         i.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = i.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select loc_poster(mm.poster_url, mm.metadata) as poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = i.list_id and loc_poster(mm.poster_url, mm.metadata) is not null order by x.position limit 4) c), '{}') end,
         me.id, me.image_url, me.aspect, me.top_text, me.bottom_text,
         cr.id, cr.kind, i.n, i.names
  from items i
  join profiles p on p.id = i.user_id
  left join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  left join memes me on me.id = i.meme_id
  left join creations cr on cr.id = i.creation_id
  where i.user_id <> auth.uid()
    and not is_blocked_between(auth.uid(), i.user_id)
    and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = i.user_id)
    and (m.id is not null or i.kind = 'meme')
  order by i.at desc;
$$;
revoke all on function feed_reposts(integer, timestamptz) from public, anon;
grant execute on function feed_reposts(integer, timestamptz) to authenticated;

-- Silinen gönderinin yeniden gönderileri de silinir.
create or replace function delete_target_reposts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from reposts where target_type = tg_argv[0] and target_id = old.id;
  return old;
end; $$;
create trigger user_library_delete_reposts after delete on user_library for each row execute function delete_target_reposts('library');
create trigger reviews_delete_reposts after delete on reviews for each row execute function delete_target_reposts('review');
create trigger memes_delete_reposts after delete on memes for each row execute function delete_target_reposts('meme');
create trigger creations_delete_reposts after delete on creations for each row execute function delete_target_reposts('creation');
create trigger lists_delete_reposts after delete on lists for each row execute function delete_target_reposts('list');
