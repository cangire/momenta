-- İngilizce katman tutarlılığı: detay sayfası (tmdbLocalized) metadata.en.title'a ham İngilizce adı yazıyordu; arama
-- aynı alana "orijinal ad Latin alfabesindeyse o" kuralıyla yazıyor. Aynı film İngilizce kullanıcıya listede ve detayda
-- farklı adla görünüyordu. Detayın yazdığı (tagline içeren) katmanlarda orijinal ad Latin ve farklıysa: ad orijinal ad,
-- İngilizce ad ikinci satır ve local_title (İçerik adları → English titles).
update media_items
set metadata = jsonb_set(
  metadata,
  '{en}',
  (metadata->'en')
    || jsonb_build_object(
         'title', metadata->>'orig_title',
         'original_title', metadata->'en'->>'title',
         'local_title', coalesce(nullif(metadata->'en'->>'local_title', ''), metadata->'en'->>'title')
       )
)
where metadata ? 'tmdb_id'
  and metadata->'en' ? 'tagline'
  and nullif(metadata->>'orig_title', '') is not null
  and nullif(metadata->'en'->>'title', '') is not null
  and metadata->'en'->>'title' <> metadata->>'orig_title';
