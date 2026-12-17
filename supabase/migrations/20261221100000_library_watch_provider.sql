-- Kütüphane: "Nerede izliyorsun?" (isteğe bağlı; ör. Netflix). Film / dizi / animede kullanıcı seçer, kartta ve içerik
-- sayfasında görünür. Kütüphane satırının parçası: aynı okuma kuralları (gizli hesapta yalnızca takipçiler), hesap
-- silmede silinir, veri dışa aktarmada gelir.
alter table user_library
  add column if not exists watch_provider text
  constraint user_library_watch_provider_len check (watch_provider is null or char_length(watch_provider) between 1 and 40);
