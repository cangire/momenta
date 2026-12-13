-- Gizlilik eksikleri:
-- 1) Gizli hesabın takipçi / takip listeleri: takipçisi olmayana kapalı (satırın taraflarından biri gizli ve bakan
--    onu göremiyorsa satır gizli; kendi satırların her zaman açık). Sayılar herkese açık kalır (follow_counts
--    security definer).
-- 2) Kart önizlemeleri (son yorumlar, beğeni / yeniden gönderi sayıları) security definer: gizli hesabın ya da
--    kilitli gönderinin bilgisi yalnızca görebilene döner.

-- Bakan bu kişiyi gizli hesap yüzünden göremiyor mu (engel ayrı denetlenir).
create or replace function private_hidden(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_private from profiles where id = p_user), false)
    and p_user is distinct from auth.uid()
    and not exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = p_user);
$$;
revoke execute on function private_hidden(uuid) from public;
grant execute on function private_hidden(uuid) to anon, authenticated;

drop policy if exists "takipler okunabilir" on follows;
drop policy if exists "takipleri gör" on follows;
create policy "takipleri gör" on follows for select using (
  auth.uid() in (follower_id, following_id)
  or not (private_hidden(follower_id) or private_hidden(following_id))
);

create or replace function follow_counts(p_user_id uuid)
returns table (followers bigint, following bigint)
language sql stable security definer set search_path = public as $$
  select (select count(*) from follows where following_id = p_user_id),
         (select count(*) from follows where follower_id = p_user_id);
$$;
revoke execute on function follow_counts(uuid) from public;
grant execute on function follow_counts(uuid) to anon, authenticated;

create or replace function comment_previews(p_items jsonb)
returns table (
  k text, total int, guarded boolean, id uuid, body text, created_at timestamptz,
  user_id uuid, username text, display_name text, avatar_url text
)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 100
  ),
  tg as (
    select r.k, r.t, x.id,
           case r.t when 'library' then (select l.media_id from user_library l where l.id = x.id)
                    when 'post' then (select g.media_id from posts g where g.id = x.id) end as media_id
    from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
    where r.t in ('library', 'meme', 'creation', 'post')
      -- Gizli hesabın ya da kilitli gönderinin yorumları yalnızca görebilene.
      and can_see_user(x.owner)
      and (r.t <> 'post' or can_see_post(x.id))
  ),
  visible as (
    select tg.k, tg.t, tg.media_id, c.*
    from tg join comments c on c.target_type = tg.t and c.target_id = tg.id
    where not is_blocked_between(auth.uid(), c.user_id)
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = c.user_id)
  ),
  -- Önizlemede yalnızca ana yorumlar (cevaplar bağlamından kopuk görünür); toplam sayı cevaplar dahil.
  ranked as (
    select v.*,
           case when v.parent_id is null
                then row_number() over (partition by v.k, v.parent_id is null order by v.created_at desc) end as nth,
           count(*) over (partition by v.k)::int as total
    from visible v
  )
  select r.k, r.total,
         r.media_id is not null and not exists (
           select 1 from user_library v where v.user_id = auth.uid() and v.media_id = r.media_id and v.status = 'completed'),
         r.id, r.body, r.created_at, p.id, p.username, p.display_name, p.avatar_url
  from ranked r join profiles p on p.id = r.user_id
  where r.nth <= 2
  order by r.k, r.created_at;
$$;
revoke all on function comment_previews(jsonb) from public, anon;
grant execute on function comment_previews(jsonb) to authenticated;

create or replace function feed_stats(p_items jsonb)
returns table (k text, likes int, liked boolean, reposts int, reposted boolean, locked boolean)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 200
  ),
  tg as (
    select r.k, r.t, x.id from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
    where can_see_user(x.owner) and (r.t <> 'post' or can_see_post(x.id))
  )
  select tg.k,
         case tg.t
           when 'library' then (select count(*)::int from library_likes l where l.library_id = tg.id)
           when 'review' then (select count(*)::int from review_likes l where l.review_id = tg.id)
           when 'meme' then (select count(*)::int from meme_likes l where l.meme_id = tg.id)
           when 'creation' then (select count(*)::int from creation_likes l where l.creation_id = tg.id)
           when 'post' then (select count(*)::int from post_likes l where l.post_id = tg.id)
           else 0 end,
         case tg.t
           when 'library' then exists (select 1 from library_likes l where l.library_id = tg.id and l.user_id = auth.uid())
           when 'review' then exists (select 1 from review_likes l where l.review_id = tg.id and l.user_id = auth.uid())
           when 'meme' then exists (select 1 from meme_likes l where l.meme_id = tg.id and l.user_id = auth.uid())
           when 'creation' then exists (select 1 from creation_likes l where l.creation_id = tg.id and l.user_id = auth.uid())
           when 'post' then exists (select 1 from post_likes l where l.post_id = tg.id and l.user_id = auth.uid())
           else false end,
         (select count(*)::int from reposts p where p.target_type = tg.t and p.target_id = tg.id),
         exists (select 1 from reposts p where p.target_type = tg.t and p.target_id = tg.id and p.user_id = auth.uid()),
         tg.t = 'post' and coalesce((select g.followers_only from posts g where g.id = tg.id), false)
  from tg;
$$;
revoke all on function feed_stats(jsonb) from public, anon;
grant execute on function feed_stats(jsonb) to authenticated;
