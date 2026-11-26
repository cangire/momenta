-- Her kullanıcı bir içeriğe tek yorum yazar (düzenleyebilir).
alter table reviews
  add column updated_at timestamptz,
  add constraint reviews_one_per_user unique (user_id, media_id);

-- Yorum listesinde yazarın puanını göstermek için user_library ile eşleşme indeksi zaten PK'da var.
