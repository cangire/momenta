-- Üretici yapay zekâ özeti için eser sayıları (yalnızca sunucu / service_role çağırır; my_creator_stats auth.uid() kullanır).
create or replace function creator_ai_stats(p_user uuid)
returns table (
  title text, kind text, created_at timestamptz,
  views int, views_7d int, likes int, comments int, critiques int, in_library int
)
language sql stable security definer set search_path = public as $$
  select c.title, c.kind::text, c.created_at,
         (select count(*)::int from creation_views v where v.creation_id = c.id),
         (select count(*)::int from creation_views v where v.creation_id = c.id and v.day > current_date - 7),
         (select count(*)::int from creation_likes l where l.creation_id = c.id),
         (select count(*)::int from comments k where k.target_type = 'creation' and k.target_id = c.id and not k.is_critique),
         (select count(*)::int from comments k where k.target_type = 'creation' and k.target_id = c.id and k.is_critique),
         (select count(*)::int from user_library ul where c.media_id is not null and ul.media_id = c.media_id)
  from creations c
  where c.user_id = p_user
  order by c.created_at desc;
$$;
revoke all on function creator_ai_stats(uuid) from public, anon, authenticated;
