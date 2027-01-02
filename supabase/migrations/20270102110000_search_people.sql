-- Kişi arama: Türkçe harf, "@" ve kelime sırası fark etmez; en yakın ad en üstte. Eskiden uygulama tabloda düz arıyordu:
-- "irem" İrem'i, "cagri" Çağrı'yı bulmuyordu ve sıra yoktu.

-- lower() sunucunun diline göre İ / ı harflerinde şaşar; önce harfler sadeleştirilir.
create or replace function people_fold(p text) returns text
language sql immutable parallel safe set search_path = public as $$
  select lower(translate(normalize(coalesce(p, ''), NFC),
    'İIıÇçĞğÖöŞşÜüÂâÀàÁáÄäÃãÅåÉéÈèÊêËëÎîÍíÌìÏïÔôÓóÒòÕõÛûÚúÙùÑñ',
    'iiiccggoossuuaaaaaaaaaaaaeeeeeeeeiiiiiiiioooooooouuuuuunn'));
$$;
revoke execute on function people_fold(text) from public, anon, authenticated;

create or replace function search_people(p_query text, p_limit int default 20)
returns table (id uuid, username text, display_name text, avatar_url text, is_private boolean, follow_state text)
language sql stable security definer set search_path = public as $$
  with q as materialized (
    select auth.uid() as uid, btrim(regexp_replace(replace(people_fold(left(p_query, 60)), '@', ''), '\s+', ' ', 'g')) as term
  ),
  hit as materialized (
    select p.id, p.username, p.display_name, p.avatar_url, p.is_private, n.name,
      p.username = replace(q.term, ' ', '') or n.name = q.term as exact,
      starts_with(p.username, replace(q.term, ' ', '')) or starts_with(n.name, q.term) as prefix,
      strpos(' ' || n.name, ' ' || q.term) > 0 as word,
      exists (select 1 from follows f where f.follower_id = q.uid and f.following_id = p.id) as following
    from q cross join profiles p
    cross join lateral (select btrim(people_fold(p.display_name)) as name) n
    where q.uid is not null and length(q.term) >= 2
      and p.id <> q.uid and p.username is not null
      -- "deniz yılmaz" ve "yılmaz deniz" aynı; "can gire" cangire adını da bulur.
      and (strpos(p.username, replace(q.term, ' ', '')) > 0
           or not exists (select 1 from unnest(string_to_array(q.term, ' ')) w where strpos(p.username || ' ' || n.name, w) = 0))
      -- Beni engelleyen çıkmaz; benim engellediğim çıkar ki engeli kaldırabileyim (ayrı bir engelliler listesi yok).
      and not exists (select 1 from blocks b where b.blocker_id = p.id and b.blocked_id = q.uid)
  ),
  -- Takipçiler yalnızca ilk 200 eşleşme için sayılır (hesap sayısı artınca da hızlı kalsın).
  pool as materialized (
    select * from hit order by exact desc, prefix desc, following desc, word desc, username limit 200
  )
  select h.id, h.username, h.display_name, h.avatar_url, h.is_private,
    case when exists (select 1 from blocks b where b.blocker_id = (select uid from q) and b.blocked_id = h.id) then 'blocked'
         when h.following then 'following'
         when exists (select 1 from follow_requests r where r.requester_id = (select uid from q) and r.target_id = h.id)
           then 'requested'
         else 'none' end
  from pool h
  order by h.exact desc, h.prefix desc, h.following desc,
    -- Takip ettiklerimin takip ettikleri.
    (select count(*) from follows f join follows mine on mine.following_id = f.follower_id
     where f.following_id = h.id and mine.follower_id = (select uid from q)) desc,
    h.word desc, (select count(*) from follows f where f.following_id = h.id) desc, h.username
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
revoke execute on function search_people(text, int) from public, anon;
grant execute on function search_people(text, int) to authenticated;
