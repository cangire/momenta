-- Dizilerde / animelerde bölüm takibi: "kaçıncı sezonun kaçıncı bölümündeyim".
-- İlerleme güncellemesi updated_at'e dokunmaz (Akış'a her bölüm yeni hareket olarak düşmesin).
alter table user_library
  add column progress_season smallint check (progress_season between 1 and 200),
  add column progress_episode smallint check (progress_episode between 0 and 5000);
