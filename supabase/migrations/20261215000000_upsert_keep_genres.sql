-- upsert_media_batch: kaynak boş tür ya da boş kapak gönderirse var olanı koru.
-- Detay sayfası (çizgi roman türü), gece işleri (oyun / kitap türü) ve kapak doldurma ile yazılan değerler,
-- içerik bir sonraki aramada türsüz / kapaksız geldiğinde siliniyordu.

create or replace function upsert_media_batch(p_source text, p_items jsonb)
returns table (external_id text, media_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  v_media_id uuid;
  v_en boolean;
  v_meta jsonb;
begin
  for item in select * from jsonb_array_elements(p_items) loop
    v_en := coalesce(item->'metadata'->>'_lang', '') = 'en';
    v_meta := coalesce(item->'metadata', '{}') - '_lang';

    select e.media_id into v_media_id
    from external_ids e
    where e.source = p_source and e.external_id = item->>'external_id';

    if v_media_id is null then
      insert into media_items (type, title, original_title, year, poster_url, genres, metadata)
      values (
        (item->>'type')::media_type,
        item->>'title',
        item->>'original_title',
        nullif(item->>'year', '')::int,
        item->>'poster_url',
        coalesce(array(select jsonb_array_elements_text(item->'genres')), '{}'),
        v_meta
      )
      returning id into v_media_id;

      insert into external_ids (media_id, source, external_id)
      values (v_media_id, p_source, item->>'external_id');
    elsif v_en then
      update media_items set
        metadata = media_items.metadata || jsonb_build_object('en', v_meta->'en')
          || jsonb_strip_nulls(jsonb_build_object(
               'vote_average', v_meta->'vote_average', 'vote_count', v_meta->'vote_count',
               'popularity', v_meta->'popularity')),
        updated_at = now()
      where id = v_media_id and v_meta ? 'en';
    else
      update media_items set
        title = item->>'title',
        original_title = item->>'original_title',
        -- Kaynak yıl vermiyorsa var olanı koru (podcast başlangıç yılı RSS'ten ayrıca yazılır).
        year = coalesce(nullif(item->>'year', '')::int, media_items.year),
        poster_url = coalesce(nullif(item->>'poster_url', ''), media_items.poster_url),
        -- YouTube hariç: YouTube verisi her yenilemede kaynaktaki haliyle yazılır (30 gün kuralı).
        genres = case when item->>'type' = 'youtube'
          then coalesce(array(select jsonb_array_elements_text(item->'genres')), '{}')
          else coalesce(nullif(array(select jsonb_array_elements_text(item->'genres')), '{}'), media_items.genres)
        end,
        metadata = media_items.metadata || v_meta,
        updated_at = now()
      where id = v_media_id;
    end if;

    external_id := item->>'external_id';
    media_id := v_media_id;
    return next;
  end loop;
end;
$$;

-- YouTube türleri de API verisi: 30 günü geçip yenilenemeyen kayıtta kapak ve diğer bilgilerle birlikte silinir.
create or replace function youtube_purge_stale() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update media_items m
  set poster_url = null,
      genres = '{}',
      metadata = m.metadata - array['overview', 'subscribers', 'video_count', 'item_count', 'channel_title', 'vote_count']
        || '{"yt_unavailable": true}'::jsonb
  where m.type = 'youtube' and youtube_data_age_at(m) < now() - interval '30 days'
    and not coalesce((m.metadata->>'yt_unavailable')::boolean, false);
  get diagnostics n = row_count;

  update media_items m set metadata = m.metadata - 'scene_videos'
  where m.metadata ? 'scene_videos'
    and coalesce(nullif(m.metadata->'scene_videos'->>'at', '')::timestamptz, m.updated_at) < now() - interval '30 days';

  delete from home_cache where key like 'yt\_search:%' and updated_at < now() - interval '2 days';
  return n;
end; $$;
