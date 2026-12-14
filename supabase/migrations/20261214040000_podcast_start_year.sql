-- Podcast başlangıç yılı: RSS'teki en eski bölüm (podcast sayfası açılınca ve gece işi podcast-years ile).
-- 1) upsert_media_batch kaynak yıl vermediğinde var olan yılı ezmesin (iTunes podcast aramasında yıl yok).
-- 2) Yılı olmayan podcastler için gece işi: günde 60 podcast, her biri 30 günde bir denenir.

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

create or replace function podcasts_missing_year(p_limit int default 60)
returns table (id uuid, feed_url text, episode_count int)
language sql stable security definer set search_path = public, extensions as $$
  select m.id, m.metadata->>'feed_url', nullif(m.metadata->>'episode_count', '')::int
  from media_items m
  where m.type = 'podcast' and m.year is null
    and coalesce(m.metadata->>'feed_url', '') like 'http%'
    and (m.metadata->>'start_year_checked_at' is null
         or (m.metadata->>'start_year_checked_at')::timestamptz < now() - interval '30 days')
  order by exists (select 1 from user_library l where l.media_id = m.id) desc, m.updated_at desc
  limit least(p_limit, 200);
$$;
revoke execute on function podcasts_missing_year(int) from public, anon, authenticated;
grant execute on function podcasts_missing_year(int) to service_role;

create or replace function set_podcast_year(p_id uuid, p_year int) returns void
language sql security definer set search_path = public, extensions as $$
  update media_items
  set year = coalesce(p_year, year),
      metadata = metadata || jsonb_build_object('start_year_checked_at', now())
  where id = p_id and type = 'podcast';
$$;
revoke execute on function set_podcast_year(uuid, int) from public, anon, authenticated;
grant execute on function set_podcast_year(uuid, int) to service_role;

select cron.schedule('podcast-years', '45 4 * * *', $cron$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/podcast-years',
    body := '{}'::jsonb,
    headers := internal_headers(),
    timeout_milliseconds := 120000
  );
$cron$);
