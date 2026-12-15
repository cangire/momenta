-- Kitap olarak kataloğa düşmüş manga / çizgi roman ciltleri (Open Library aramasından; 2026-12-15'te 31 kayıt). Bunların
-- kendi türleri var (manga: AniList, çizgi roman: Apple / GCD); arama artık bunları almıyor (openlibrary.ts
-- isComicVolume). Kimse kütüphanesine / listesine eklemedi, yorum / gönderi yok (kontrol edildi); yine de bağlantısı
-- olan kayıt silinmez.
with bad(ol_work_id) as (values
  ('OL13268171W'),
  ('OL13770232W'),
  ('OL15378683W'),
  ('OL15449770W'),
  ('OL17213528W'),
  ('OL19921538W'),
  ('OL20006893W'),
  ('OL20009816W'),
  ('OL20053587W'),
  ('OL20066940W'),
  ('OL20181821W'),
  ('OL26050012W'),
  ('OL3963395W'),
  ('OL3963409W'),
  ('OL3963416W'),
  ('OL3963421W'),
  ('OL3963460W'),
  ('OL5798992W'),
  ('OL8215661W'),
  ('OL8755980W'),
  ('OL8756002W'),
  ('OL8756003W'),
  ('OL8756013W'),
  ('OL8756038W'),
  ('OL8756045W'),
  ('OL8756056W'),
  ('OL8809252W'),
  ('OL8809253W'),
  ('OL8809254W'),
  ('OL8809255W'),
  ('OL8988597W')
)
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
