-- Sizden gelenler'e kullanıcıların kendi kitapları (yeni enum değeri ayrı işlemde: hemen sonraki migration kullanır).
alter type creation_kind add value if not exists 'book';
