-- İngilizce katmanı doldurma işi (media-en-fill, 10 dakikada bir): eksik olanlar (kütüphanelerde olanlar önce) ve
-- yazma yardımcısı.
create or replace function media_missing_en(p_limit int default 150)
returns table (id uuid, tmdb_type text, tmdb_id int)
language sql stable security definer set search_path = public as $$
  select m.id, m.metadata->>'tmdb_type', (m.metadata->>'tmdb_id')::int
  from media_items m
  where m.metadata ? 'tmdb_id' and not m.metadata ? 'en'
    and m.metadata->>'tmdb_type' in ('movie', 'tv')
  order by exists (select 1 from user_library l where l.media_id = m.id) desc, m.updated_at desc
  limit least(p_limit, 500);
$$;
revoke execute on function media_missing_en(int) from public, anon, authenticated;
grant execute on function media_missing_en(int) to service_role;

create or replace function set_media_en(p_id uuid, p_en jsonb) returns void
language sql security definer set search_path = public as $$
  update media_items set metadata = metadata || jsonb_build_object('en', p_en) where id = p_id;
$$;
revoke execute on function set_media_en(uuid, jsonb) from public, anon, authenticated;
grant execute on function set_media_en(uuid, jsonb) to service_role;

select cron.schedule('media-en-fill', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/media-en-fill',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$$);
