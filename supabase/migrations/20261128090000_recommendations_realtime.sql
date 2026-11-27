-- Yeni öneri gelince uygulama anında haber alsın (ana sayfa kartı, Akış rozeti).
-- RLS geçerli: herkes yalnızca kendisine gelen/gönderdiği önerilerin olaylarını alır.
alter publication supabase_realtime add table recommendations;
