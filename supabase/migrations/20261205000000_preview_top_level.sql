-- Akış kartının altındaki son yorumlar: cevaplar gösterilmez, yalnızca gönderinin altındaki ana yorumlar.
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
