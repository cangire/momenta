-- Dış API sonuçlarını katalog önbelleğine yazar.
-- Her öğe external_ids üzerinden eşleşir: varsa günceller, yoksa yeni media_items satırı açar.
-- Yalnızca service_role (Edge Function / worker) çağırabilir.

create or replace function upsert_media_batch(p_source text, p_items jsonb)
returns table (external_id text, media_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_media_id uuid;
begin
  for item in select * from jsonb_array_elements(p_items) loop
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
        coalesce(item->'metadata', '{}')
      )
      returning id into v_media_id;

      insert into external_ids (media_id, source, external_id)
      values (v_media_id, p_source, item->>'external_id');
    else
      update media_items set
        title = item->>'title',
        original_title = item->>'original_title',
        year = nullif(item->>'year', '')::int,
        poster_url = item->>'poster_url',
        genres = coalesce(array(select jsonb_array_elements_text(item->'genres')), '{}'),
        metadata = media_items.metadata || coalesce(item->'metadata', '{}'),
        updated_at = now()
      where id = v_media_id;
    end if;

    external_id := item->>'external_id';
    media_id := v_media_id;
    return next;
  end loop;
end;
$$;

revoke all on function upsert_media_batch(text, jsonb) from public, anon, authenticated;
grant execute on function upsert_media_batch(text, jsonb) to service_role;
