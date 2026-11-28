-- Meme sonradan bir içeriğe bağlanınca (ya da bağlantı değişince) yapay zekâ denetimi yeniden çalışır: bağlandığı
-- içerikle açıkça ilgisizse kaldırılır ve sahibine bildirilir.
create trigger memes_ai_recheck after update of media_id on memes
  for each row when (new.media_id is distinct from old.media_id and new.media_id is not null)
  execute function on_meme_ai_check();
