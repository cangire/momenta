-- İçeriğin ek bilgisi (metadata) parça parça yazılır: yalnızca değişen alanlar birleştirilir. Bütün sütunu yazınca aynı anda
-- çalışan iki işlev (içerik sayfası, Reels, fiyat işi) birbirinin yazdığını siliyordu.
create function merge_media_metadata(p_id uuid, p_patch jsonb, p_remove text[] default '{}') returns void
language sql security invoker set search_path = public as $$
  update media_items set metadata = (coalesce(metadata, '{}'::jsonb) || p_patch) - p_remove where id = p_id;
$$;
revoke execute on function merge_media_metadata(uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function merge_media_metadata(uuid, jsonb, text[]) to service_role;
