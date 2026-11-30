-- Çok dilli katalog: İngilizce istekten gelen kayıt (metadata._lang = 'en') var olan bir içeriğin Türkçe adını /
-- kapağını / özetini ezmez; yalnızca metadata.en katmanına yazılır. Yeni içerik İngilizce adıyla eklenir (Türkçe
-- istek geldiğinde ad Türkçeye döner, en katmanı kalır).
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
        year = nullif(item->>'year', '')::int,
        poster_url = item->>'poster_url',
        genres = coalesce(array(select jsonb_array_elements_text(item->'genres')), '{}'),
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
