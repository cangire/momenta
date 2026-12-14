-- Momenta puanı: kullanıcıların kütüphanede verdiği puanların ortalaması. Kaynağı puan vermeyen türlerde (müzik,
-- podcast, çizgi roman, sesli kitap…) aramada ve keşifte yedek puan; içerik sayfasında ayrı gösterilir.
-- Gizlilik: gizli hesapların puanı sayılmaz; en az 5 oy yoksa dönmez (tek kişinin puanı çıkarılamasın).
-- Sorgu anında hesaplanır (user_library_media_idx); ayrı sayaç tutulmaz.

create or replace function momenta_ratings(p_ids uuid[])
returns table (media_id uuid, rating numeric, votes int)
language sql stable security definer set search_path = public, extensions as $$
  select l.media_id, round(avg(l.rating)::numeric, 1), count(*)::int
  from user_library l
  join profiles p on p.id = l.user_id
  where l.media_id = any (p_ids[1:200])
    and l.rating is not null
    and not p.is_private
  group by l.media_id
  having count(*) >= 5
$$;

revoke all on function momenta_ratings(uuid[]) from public, anon;
grant execute on function momenta_ratings(uuid[]) to authenticated, service_role;
