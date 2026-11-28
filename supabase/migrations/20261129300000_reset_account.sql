-- Hesabı sıfırla: aynı hesapla baştan başlamak için kullanıcının içerik izlerini siler — kütüphane ve puanlar,
-- yorumlar / cevaplar / beğeniler, memeler, eserler, listeler, öneri önbellekleri. Kalanlar: profil, takipçiler ve
-- takip edilenler, gruplar ve sohbetler, üyelik, bağlı hesaplar (Steam / Xbox bir sonraki eşitlemede oyunları yeniden
-- ekleyebilir). Yüklenen dosyalar gece temizliğinde silinir.
create or replace function reset_my_account()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n_library int; n_reviews int; n_memes int; n_creations int; n_lists int;
begin
  if uid is null then raise exception 'Giriş gerekli'; end if;
  delete from review_likes where user_id = uid;
  delete from review_replies where user_id = uid;
  delete from reviews where user_id = uid;
  get diagnostics n_reviews = row_count;
  delete from user_library where user_id = uid;
  get diagnostics n_library = row_count;
  delete from meme_likes where user_id = uid;
  delete from meme_stars where user_id = uid;
  delete from memes where user_id = uid;
  get diagnostics n_memes = row_count;
  delete from creation_likes where user_id = uid;
  delete from comments where user_id = uid;
  delete from creations where user_id = uid;
  get diagnostics n_creations = row_count;
  delete from list_likes where user_id = uid;
  delete from lists where user_id = uid;
  get diagnostics n_lists = row_count;
  delete from suggestion_cache where user_id = uid;
  delete from assistant_cache where user_id = uid;
  return jsonb_build_object('library', n_library, 'reviews', n_reviews, 'memes', n_memes,
                            'creations', n_creations, 'lists', n_lists);
end; $$;
revoke execute on function reset_my_account() from public, anon;
grant execute on function reset_my_account() to authenticated;
