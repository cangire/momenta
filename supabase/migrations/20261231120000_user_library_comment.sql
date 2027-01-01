-- Yalnızca açıklama; veri, izin ve davranış değişmez. Buluttan migration göndermenin ilk kalıcı denemesi.
comment on table public.user_library is
  'Kişinin kütüphanesi. Başkalarının satırları da okunabildiği için sayım ve sorgulara user_id koşulu eklenir.';
