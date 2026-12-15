-- Sarkaç (CC BY-NC): akıştaki yazıların özeti 300 karakterle sınırlı (feeds.ts summaryMax). Akıştan düşmüş eski
-- kayıtlar yeniden yazılmadığı için uzun özetle kalmıştı; aynı kuralla kısaltılır (300 karakter + "…").
update media_items
set metadata = jsonb_set(metadata, '{overview}', to_jsonb(rtrim(left(metadata->>'overview', 300)) || '…'))
where metadata->>'feed_source' = 'sarkac'
  and length(metadata->>'overview') > 301;
