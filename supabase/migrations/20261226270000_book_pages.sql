-- Kitapta kalınan sayfa progress_episode'da (manga bölümü gibi). Toplam sayfa baskıya göre değişir ve kataloğdaki sayı
-- baskıların ortancası: kullanıcı kendi baskısınınkini yazabilir.
alter table user_library add column if not exists page_total int check (page_total between 1 and 5000);
