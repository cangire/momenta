-- Sarkaç (okuma köşesi): içerik CC BY-NC 4.0, görseller lisans dışı; Momenta ticari olduğu için görsel gösterilmez
-- (feeds.ts: images false). Katalogda kalan eski görseller silinir. upsert_media_batch boş kapakta eskisini koruduğu
-- için kendiliğinden gitmezlerdi; bundan sonra kaynak kapak göndermediği için boş kalırlar.
update media_items
set poster_url = null
where metadata->>'feed_source' = 'sarkac'
  and poster_url is not null;
