-- Yıllık rozetler: kişinin yıl yıl, tür tür bitirdikleri. Aynı içerik (ör. Steam + Xbox) bir yılda bir kez sayılır,
-- tekrarlar kendi yılında. Tarihi bilinmeyenler sayılmaz. Gizli hesapta satır erişimi (RLS) yüzünden boş döner.
create or replace function finishes_by_year(p_user uuid)
returns table (year int, type media_type, items int)
language sql stable security invoker set search_path = public as $$
  select extract(year from d)::int, m.type, count(distinct library_key(m.type, m.title))::int
  from user_library l
  join media_items m on m.id = l.media_id
  cross join lateral unnest(array_append(l.past_finishes, l.finished_on)) d
  where l.user_id = p_user and d is not null
  group by 1, 2
  order by 1 desc, 3 desc;
$$;
revoke execute on function finishes_by_year(uuid) from public, anon;
grant execute on function finishes_by_year(uuid) to authenticated;
