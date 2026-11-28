-- Akış > "Sana özel": takip etmediğin insanların yorumları, yüksek puanları ve listeleri; sana uygunluğa göre sıralı.
-- Puan: tazelik (14 günlük yarı ömür) × (1 + kütüphanende varsa 2 + zevki benzeyen biriyse en fazla 1.5 + yorumsa 0.5).
-- Zevk komşusu: ikinizin de 7+ puan verdiği ya da bitirdiği en az 2 ortak içerik. Kişi başına en fazla 3 gönderi.
create or replace function for_you_feed(p_limit int default 30, p_offset int default 0)
returns table (
  kind text,
  at timestamptz,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  media_id uuid,
  media_type media_type,
  media_title text,
  poster_url text,
  status library_status,
  rating smallint,
  body text,
  has_spoiler boolean,
  list_id uuid,
  list_title text,
  list_count integer,
  list_covers text[],
  reason text
)
language sql
stable
security invoker
set search_path = public
as $$
  with me as (select auth.uid() as id),
  excluded as (
    select (select id from me) as id
    union select f.following_id from follows f where f.follower_id = (select id from me)
    union select b.blocked_id from blocks b where b.blocker_id = (select id from me)
  ),
  mine as (
    select l.media_id, (coalesce(l.rating, 0) >= 7 or l.status = 'completed') as liked
    from user_library l where l.user_id = (select id from me)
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
           null::smallint as rating, r.body, r.has_spoiler, null::uuid as list_id
    from reviews r
    where r.created_at > now() - interval '90 days' and r.user_id not in (select id from excluded)
    union all
    select 'library', l.updated_at, l.user_id, l.media_id, l.status, l.rating, null, null, null
    from user_library l
    where l.updated_at > now() - interval '90 days' and l.rating >= 8 and l.source = 'manual'
      and l.user_id not in (select id from excluded)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id
    from lists li
    where li.is_public and li.created_at > now() - interval '90 days'
      and li.user_id not in (select id from excluded)
      and exists (select 1 from list_items i where i.list_id = li.id)
  ),
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.kind = 'review' then 0.5 else 0 end) as score
    from items i
    left join neighbours n on n.user_id = i.user_id
  ),
  capped as (
    select s.*, row_number() over (partition by s.user_id order by s.score desc) as nth from scored s
  )
  select c.kind, c.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, c.status, c.rating, c.body, c.has_spoiler,
         c.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = c.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(q.poster_url order by q.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = c.list_id and mm.poster_url is not null order by x.position limit 4) q), '{}') end,
         case when c.in_mine then 'Kütüphanende de var'
              when c.overlap is not null then 'Zevkiniz benziyor'
              else 'Toplulukta yeni' end
  from capped c
  join profiles p on p.id = c.user_id
  join media_items m on m.id = c.media_id
  left join lists li on li.id = c.list_id
  where c.nth <= 3 and not is_blocked_between(auth.uid(), c.user_id)
  order by c.score desc, c.at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0);
$$;
revoke execute on function for_you_feed(int, int) from public, anon;
grant execute on function for_you_feed(int, int) to authenticated;

create index if not exists reviews_created_idx on reviews (created_at desc);
create index if not exists lists_public_created_idx on lists (created_at desc) where is_public;
