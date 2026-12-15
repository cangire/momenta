-- 20261220030000_books_remove_manga'nın kaçırdığı iki manga cildi (Open Library'de çizgi roman konusu yok):
-- "Attack on Titan, Vol. 13" ve "Nausicaä of the Valley of Wind". Bağlantısı (kütüphane, liste, yorum...) yok;
-- yine de bağlantısı olan kayıt silinmez.
with bad(ol_work_id) as (values ('OL26751611W'), ('OL3963482W'))
delete from media_items m
using bad
where m.type = 'book'
  and m.metadata->>'ol_work_id' = bad.ol_work_id
  and not exists (select 1 from user_library x where x.media_id = m.id)
  and not exists (select 1 from reviews x where x.media_id = m.id)
  and not exists (select 1 from list_items x where x.media_id = m.id)
  and not exists (select 1 from posts x where x.media_id = m.id)
  and not exists (select 1 from creations x where x.media_id = m.id)
  and not exists (select 1 from memes x where x.media_id = m.id)
  and not exists (select 1 from chat_group_messages x where x.media_id = m.id)
  and not exists (select 1 from recommendations x where x.media_id = m.id);
