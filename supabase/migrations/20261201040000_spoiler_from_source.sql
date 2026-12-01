-- Spoiler kaynaktan gelir: spoiler olabilecek bir sahneden (Reels sahneleri, başlığından: ölüm, final, sonu…) ya da
-- spoiler işaretli bir anlığın / kesitin sesinden veya aynı sahne videosundan yapılan anlık ve kesit zorunlu olarak
-- spoiler işaretlenir; işaret sonradan kaldırılamaz. (İstemci de anahtarı kilitler; kural burada garanti altında.)

-- Sahne başlığından spoiler tahmini (sunucudaki isSpoilerTitle ile aynı kalıp).
create or replace function is_spoiler_title(p text) returns boolean
language sql immutable as $$
  select coalesce(p, '') ~* '(spoiler|ending|finale|\yfinal\y|death|\ydies\y|\ydied\y|killed|\ykills?\y|reveal|twist|ölüm|ölüyor|öldü|öldür|son sahne|sonu\y|finali|ifşa|son bölüm)';
$$;

create or replace function memes_spoiler_from_source() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  key text;
begin
  if new.has_spoiler then return new; end if;
  -- Kaynak YouTube videosu: kesitte doğrudan, anlıkta sahne karesinin adresinden (i.ytimg.com/vi/<id>/…).
  key := coalesce(new.clip_youtube_id, substring(new.image_url from '^https://i\.ytimg\.com/vi/([A-Za-z0-9_-]{11})/'));
  if key is not null and new.media_id is not null and exists (
    select 1 from media_items m, jsonb_array_elements(coalesce(m.metadata->'scene_videos'->'vids', '[]'::jsonb)) v
    where m.id = new.media_id and v->>'key' = key and is_spoiler_title(v->>'name')
  ) then
    new.has_spoiler := true;
    return new;
  end if;
  -- Aynı sahne videosundan ya da aynı sesten yapılmış spoiler işaretli bir anlık / kesit varsa.
  if exists (
    select 1 from memes x
    where x.id <> new.id and x.has_spoiler
      and ((key is not null and (x.clip_youtube_id = key or x.image_url like 'https://i.ytimg.com/vi/' || key || '/%'))
           or (new.audio_url is not null and x.audio_url = new.audio_url))
  ) then
    new.has_spoiler := true;
  end if;
  return new;
end; $$;

drop trigger if exists memes_spoiler_from_source on memes;
create trigger memes_spoiler_from_source before insert or update of has_spoiler, clip_youtube_id, image_url, audio_url
  on memes for each row execute function memes_spoiler_from_source();
