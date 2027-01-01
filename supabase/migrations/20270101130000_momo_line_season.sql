-- Momo'nun sezon sonu cümleleri sezona göre ayrı saklanır: ilk sezonun sonundaki tepki ile son sezonunki aynı olmasın.
-- 0: sezona bağlı değil (ekleme, başlama, bitirme, çok uzun seride ara durak).
alter table public.momo_lines
  add column season smallint not null default 0 check (season between 0 and 200),
  drop constraint momo_lines_media_id_lang_kind_line_key,
  add constraint momo_lines_uniq unique (media_id, lang, kind, season, line);
