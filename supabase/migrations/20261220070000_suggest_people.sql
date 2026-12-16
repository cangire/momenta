-- Tanıyabileceğin kişiler: yeni kullanıcının boş "Takip ettiklerin" akışında ve kişi aramasında gösterilir.
-- Sıra: kütüphanede ortak içerik sayısı, sonra takipçi sayısı, sonra kütüphane büyüklüğü (henüz kütüphanesi boş olan
-- yeni kullanıcıya en etkin hesaplar çıkar). Yalnızca herkese açık, kütüphanesi boş olmayan, engellenmemiş,
-- sessize alınmamış, zaten takip edilmeyen ya da istek gönderilmemiş hesaplar. Kütüphaneler zaten herkese açık
-- okunur (user_library RLS), "N ortak" bilgisi yeni bir şey açığa çıkarmaz.
create or replace function suggest_people(p_limit int default 10)
returns table (id uuid, username text, display_name text, avatar_url text, common int, followers int)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  mine as (select l.media_id from user_library l where l.user_id = (select uid from me)),
  cand as (
    select p.id, p.username, p.display_name, p.avatar_url,
      (select count(*) from user_library l join mine m on m.media_id = l.media_id where l.user_id = p.id)::int as common,
      (select count(*) from follows f where f.following_id = p.id)::int as followers,
      (select count(*) from user_library l where l.user_id = p.id)::int as lib
    from profiles p
    where (select uid from me) is not null
      and p.id <> (select uid from me)
      and not p.is_private
      and p.username is not null
      and not is_blocked_between((select uid from me), p.id)
      and not exists (select 1 from mutes x where x.muter_id = (select uid from me) and x.muted_id = p.id)
      and not exists (select 1 from follows f where f.follower_id = (select uid from me) and f.following_id = p.id)
      and not exists (select 1 from follow_requests r
                      where r.requester_id = (select uid from me) and r.target_id = p.id)
  )
  select c.id, c.username, c.display_name, c.avatar_url, c.common, c.followers
  from cand c
  where c.lib > 0
  order by c.common desc, c.followers desc, c.lib desc, c.username
  limit least(greatest(coalesce(p_limit, 10), 1), 20);
$$;
revoke execute on function suggest_people(int) from public, anon;
grant execute on function suggest_people(int) to authenticated;
