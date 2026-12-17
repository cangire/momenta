-- Kütüphanede ekleme tarihi: "Son eklenen" sıralaması için. updated_at durum / puan değişince yenilenir, bu sütun
-- yalnızca ilk eklemede yazılır (upsert'te gönderilmediği için sonraki kayıtlar onu değiştirmez).
-- Var olan satırlar için gerçek ekleme tarihi bilinmiyor: en iyi tahmin son güncelleme (updated_at).
-- Güncellemede çalışan tek tetikleyici yalnızca status değişince çalışır (library_finished_suggest); bu doldurma
-- onu tetiklemez, akışa da düşmez (akış updated_at'e bakar, o değişmiyor).
alter table user_library add column if not exists added_at timestamptz;
update user_library set added_at = updated_at where added_at is null;
alter table user_library alter column added_at set default now();
alter table user_library alter column added_at set not null;
create index if not exists user_library_user_added on user_library (user_id, added_at desc);
