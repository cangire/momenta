-- Manga (manhwa / manhua / one-shot dahil) ve novel (light novel / web novel): AniList'ten gelen, bölüm / cilt ile
-- ilerleyen iki yeni içerik türü. Yeni enum değeri aynı işlemde kullanılamadığı için ayrı dosyada.
alter type media_type add value if not exists 'manga';
alter type media_type add value if not exists 'novel';
