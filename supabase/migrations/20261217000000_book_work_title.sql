-- Kitap araması Türkçe arayüzde eserin Türkçe baskısının adını kaydeder ("Harry Potter ve Ateş Kadehi"); eserin
-- kendi adı metadata.work_title'da. İngilizce arayüzde ad: İngilizce katman (metadata.en.title), yoksa eser adı,
-- yoksa kayıtlı ad. work_title yalnızca kitaplarda var; diğer türler için kural değişmez.
create or replace function loc_title(p_title text, p_meta jsonb) returns text
language sql stable set search_path = public as $$
  select case when ui_lang() = 'en'
              then coalesce(nullif(p_meta->'en'->>'title', ''), nullif(p_meta->>'work_title', ''), p_title)
              else p_title end;
$$;
