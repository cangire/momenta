-- İçerik adı tercihi (Ayarlar → İçerik adları; istemci X-Title-Mode başlığıyla gönderir). Katalog kaydı değişmez,
-- seçim gösterimde uygulanır; sunucu fonksiyonlarında _shared/i18n.ts shownTitle aynı kural.
--   auto     : bugünkü kural.
--   original : kitapta eser adı (work_title), filmde Latin alfabesindeki orijinal ad (orig_title).
--   local    : arayüz dilindeki ad (Türkçe: local_title; İngilizce: en.local_title, en.title, work_title).

create or replace function ui_title_mode() returns text
language sql stable set search_path = public as $$
  select case lower(coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-title-mode', ''))
           when 'original' then 'original' when 'local' then 'local' else 'auto' end;
$$;

create or replace function loc_title(p_title text, p_meta jsonb) returns text
language sql stable set search_path = public as $$
  select case
    when ui_title_mode() = 'original'
      then coalesce(nullif(p_meta->>'work_title', ''), nullif(p_meta->>'orig_title', ''),
                    case when ui_lang() = 'en' then nullif(p_meta->'en'->>'title', '') end, p_title)
    when ui_title_mode() = 'local' and ui_lang() = 'en'
      then coalesce(nullif(p_meta->'en'->>'local_title', ''), nullif(p_meta->'en'->>'title', ''),
                    nullif(p_meta->>'work_title', ''), p_title)
    when ui_title_mode() = 'local'
      then coalesce(nullif(p_meta->>'local_title', ''), p_title)
    when ui_lang() = 'en'
      then coalesce(nullif(p_meta->'en'->>'title', ''), nullif(p_meta->>'work_title', ''), p_title)
    else p_title
  end;
$$;

-- Eski TMDB kayıtları: aramadaki kural (pickTitles) orijinal ad Latin alfabesindeyse onu ad, Türkçe adı ikinci satır
-- (original_title) yapıyordu. Ad Latin alfabesindeyse ve ikinci satır farklıysa: orig_title = ad,
-- local_title = ikinci satır. Ad Latin değilse ad zaten yerel; orijinal ad okunamadığı için orig_title yazılmaz.
update media_items
set metadata = metadata
  || jsonb_build_object('orig_title', title)
  || case when original_title is not null and original_title <> title
          then jsonb_build_object('local_title', original_title) else '{}'::jsonb end
where type in ('movie', 'tv', 'anime')
  and metadata ? 'tmdb_id'
  and not metadata ? 'orig_title'
  and title !~ '[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF]'
  -- İkinci satır Latin değilse (Japonca, Korece…) ad zaten Türkçe ad, ikinci satır okunamayan orijinal: atla.
  and (original_title is null or original_title !~ '[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF]');

-- İngilizce katmanda da aynı: en.title orijinal ad, en.original_title İngilizce ad.
update media_items
set metadata = jsonb_set(metadata, '{en,local_title}', to_jsonb(metadata->'en'->>'original_title'))
where type in ('movie', 'tv', 'anime')
  and metadata ? 'tmdb_id'
  and metadata->'en'->>'local_title' is null
  and nullif(metadata->'en'->>'original_title', '') is not null
  and metadata->'en'->>'original_title' <> coalesce(metadata->'en'->>'title', '')
  and coalesce(metadata->'en'->>'title', '') !~ '[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF]'
  and metadata->'en'->>'original_title' !~ '[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF]';
