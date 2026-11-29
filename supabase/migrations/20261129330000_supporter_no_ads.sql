-- Destekçi üyeler akışta sponsorlu kart (reklam) görmez.
create or replace function my_sponsored(p_limit int default 3)
returns table (
  id uuid, advertiser text, title text, body text, image_url text, cta_label text, link_url text,
  media_id uuid, media_title text, media_poster text, creation_id uuid
)
language sql volatile security definer set search_path = public as $$
  with taste as (
    select m.type, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = auth.uid() and (coalesce(l.rating, 0) >= 7 or l.status in ('completed', 'planned', 'in_progress'))
    order by l.updated_at desc
    limit 300
  ),
  my_types as (select distinct type from taste),
  my_genres as (select distinct g from taste, unnest(taste.genres) g),
  scored as (
    select s.*,
      s.weight
        * (1 + case when cardinality(s.target_types) = 0 then 0
                    when exists (select 1 from my_types t where t.type = any (s.target_types)) then 2 else -1 end)
        * (1 + (select count(*) from my_genres mg where mg.g = any (s.target_genres)))
        * random() as score,
      (cardinality(s.target_types) = 0 or exists (select 1 from my_types t where t.type = any (s.target_types)))
        as type_ok
    from sponsored_placements s
    where s.active and s.status = 'approved' and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
      and (s.requested_by is null or s.requested_by <> auth.uid())
  )
  select s.id, s.advertiser, s.title, s.body, s.image_url, s.cta_label, s.link_url,
         s.media_id, m.title, m.poster_url, s.creation_id
  from scored s
  left join media_items m on m.id = s.media_id
  where auth.uid() is not null and s.type_ok
    -- Destekçiler akışta sponsorlu kart görmez.
    and not coalesce((select p.is_supporter from profiles p where p.id = auth.uid()), false)
  order by s.score desc
  limit least(p_limit, 5);
$$;
revoke execute on function my_sponsored(int) from public, anon;
grant execute on function my_sponsored(int) to authenticated;
