-- Seslendirmeler iPhone'da sıkıştırılmamış kaydedilip cihazda temizleniyor (WAV): depo bu türleri de kabul etsin.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
                               'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm',
                               'audio/wav', 'audio/x-wav', 'audio/wave',
                               'video/mp4', 'video/quicktime']
where id = 'memes';
