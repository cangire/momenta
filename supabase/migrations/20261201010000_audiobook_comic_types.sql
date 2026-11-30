-- Sesli kitap (iTunes) ve çizgi roman (Comic Vine). Yeni enum değerleri ayrı dosyada.
alter type media_type add value if not exists 'audiobook';
alter type media_type add value if not exists 'comic';
