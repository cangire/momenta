-- Kesit yazı şeridinin görünümü (arka plan rengi, yazı stili, hizalama). Şerit videonun dışında, üstünde durur.
alter table memes
  add column if not exists caption_style jsonb
    check (caption_style is null or (jsonb_typeof(caption_style) = 'object' and octet_length(caption_style::text) <= 200));
