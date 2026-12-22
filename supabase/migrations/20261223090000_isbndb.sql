-- ISBNdb (ücretli abonelik): yeni Türkçe kitaplar ve hızlı kapaklar. Şartlar: docs/third-party-terms.md → ISBNdb.
-- ISBNdb'den gelen her alan metadata.isbndb_* ile işaretlenir; abonelik bitince 30 gün içinde isbndb_purge() çalışır.

-- Arama önbelleği: aynı arama 30 gün yeniden sorulmaz.
create table isbndb_cache (
  query text primary key,
  works jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table isbndb_cache enable row level security;

-- Günlük hak (dönen her sonuç bir hak; UTC gece yarısı sıfırlanır).
create table isbndb_usage (
  day date primary key,
  results int not null default 0,
  warned boolean not null default false
);
alter table isbndb_usage enable row level security;

-- Hak ayırır; sınır aşılacaksa false. Eksi değer iade eder (dönen sonuç ayrılandan azsa).
create or replace function isbndb_claim(p_results int, p_limit int default 4500) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'UTC')::date;
  u int;
  a record;
begin
  insert into isbndb_usage (day) values (d) on conflict (day) do nothing;
  update isbndb_usage set results = greatest(results + p_results, 0)
  where day = d and (p_results <= 0 or results + p_results <= p_limit)
  returning results into u;
  if u is null then return false; end if;
  if u >= p_limit * 0.8 then
    update isbndb_usage set warned = true where day = d and not warned;
    if found then
      for a in select user_id from admins loop
        perform notify(a.user_id, null, 'provider_alert', 'ISBNdb günlük hakkının %80''i kullanıldı',
          'Bugün ' || u || ' / ' || p_limit || ' sonuç. Hak bitince kitap araması yalnızca Open Library ile sürer.',
          '/admin-usage');
      end loop;
    end if;
  end if;
  return true;
end; $$;
revoke all on function isbndb_claim(int, int) from public, anon, authenticated;
grant execute on function isbndb_claim(int, int) to service_role;

-- Var olan kitaba (Open Library kaydı) ISBNdb kapağı ve tanıtımı. Eski kapak ol_poster'da saklanır.
-- p_items: [{id, external_id, isbn, cover, overview}]
create or replace function isbndb_attach(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare i jsonb;
begin
  for i in select * from jsonb_array_elements(p_items) loop
    update media_items m set
      poster_url = coalesce(i->>'cover', m.poster_url),
      metadata = (case when m.metadata ? 'ol_work_id' then m.metadata - 'isbndb_only' else m.metadata end)
        || jsonb_strip_nulls(jsonb_build_object(
             'isbndb_isbn', i->'isbn', 'isbndb_cover', i->'cover', 'isbndb_overview', i->'overview'))
        || case when m.metadata ? 'isbndb_cover' or i->>'cover' is null then '{}'::jsonb
                else jsonb_build_object('ol_poster', m.poster_url) end
    where m.id = (i->>'id')::uuid and m.type = 'book';
    if found then
      insert into external_ids (media_id, source, external_id)
      values ((i->>'id')::uuid, 'isbndb', i->>'external_id')
      on conflict do nothing;
    end if;
  end loop;
end; $$;
revoke all on function isbndb_attach(jsonb) from public, anon, authenticated;
grant execute on function isbndb_attach(jsonb) to service_role;

-- Kütüphanede ya da başka yerde duran, yalnızca ISBNdb'den bilinen kitaplar (çıkış adımı Open Library'de arar).
create or replace function isbndb_only_books(p_limit int default 100, p_after uuid default null)
returns table (id uuid, isbn text)
language sql stable security definer set search_path = public as $$
  select m.id, m.metadata->>'isbndb_isbn' from media_items m
  where m.type = 'book' and m.metadata ? 'isbndb_only' and (p_after is null or m.id > p_after)
  order by m.id
  limit least(greatest(p_limit, 1), 500);
$$;
revoke all on function isbndb_only_books(int, uuid) from public, anon, authenticated;
grant execute on function isbndb_only_books(int, uuid) to service_role;

-- Yalnızca ISBNdb'den bilinen kitap Open Library'de bulundu: kayıt (ve ona bağlı puan, not, liste) aynı kalır, bilgisi
-- Open Library'ye geçer. Ardından upsert_media_batch('openlibrary') bilgileri yazar.
create or replace function isbndb_adopt(p_id uuid, p_ol_external_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  -- Zaten Open Library kaydı olan kitaba dokunulmaz.
  if not exists (select 1 from media_items where id = p_id and metadata ? 'isbndb_only') then return false; end if;
  insert into external_ids (media_id, source, external_id) values (p_id, 'openlibrary', p_ol_external_id)
  on conflict do nothing;
  if not found then return false; end if;
  -- ISBNdb'den gelen işaretsiz alanlar (tür, yıl, sayfa, tanıtım) da gider; yalnızca işaretliler kalır.
  update media_items set genres = '{}', year = null,
    metadata = coalesce((select jsonb_object_agg(k, v) from jsonb_each(metadata) e(k, v)
                         where k like 'isbndb\_%' and k <> 'isbndb_only'), '{}'::jsonb)
  where id = p_id;
  return true;
end; $$;
revoke all on function isbndb_adopt(uuid, text) from public, anon, authenticated;
grant execute on function isbndb_adopt(uuid, text) to service_role;

-- ISBNdb verisini siler: abonelik bitince (p_isbn boş) hepsi, kaldırma bildiriminde tek kitap. Open Library kaydı eski
-- kapağına döner. Yalnızca ISBNdb'den bilinen kitapta satır kalır (kullanıcının puanı, notu, listesi kaybolmasın);
-- adı "ISBN …" olur, çünkü şartlar yalnızca çıplak ISBN'in saklanmasına izin veriyor.
create or replace function isbndb_purge(p_isbn text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int; k int;
begin
  delete from external_ids e using media_items m
  where e.source = 'isbndb' and m.id = e.media_id and (p_isbn is null or m.metadata->>'isbndb_isbn' = p_isbn);

  -- Mağaza bağlantıları kitabın adını taşıyor.
  delete from availability a using media_items m
  where m.id = a.media_id and m.metadata ? 'isbndb_only' and (p_isbn is null or m.metadata->>'isbndb_isbn' = p_isbn);

  update media_items m set
    title = 'ISBN ' || (m.metadata->>'isbndb_isbn'), original_title = null, year = null, poster_url = null,
    genres = '{}', metadata = jsonb_build_object('isbn', m.metadata->>'isbndb_isbn'), updated_at = now()
  where m.metadata ? 'isbndb_only' and (p_isbn is null or m.metadata->>'isbndb_isbn' = p_isbn);
  get diagnostics n = row_count;

  update media_items m set
    poster_url = case when m.metadata ? 'isbndb_cover' then m.metadata->>'ol_poster' else m.poster_url end,
    -- Tanıtım yazısı detay sayfasında overview'a da yazılır: detay yeniden çekilsin.
    metadata = m.metadata - array['isbndb_isbn', 'isbndb_cover', 'isbndb_overview', 'ol_poster', 'overview',
                                  'detail_fetched_at', 'detail_version'],
    updated_at = now()
  where m.metadata ? 'isbndb_isbn' and (p_isbn is null or m.metadata->>'isbndb_isbn' = p_isbn);
  get diagnostics k = row_count;

  delete from isbndb_cache where true;
  return n + k;
end; $$;
revoke all on function isbndb_purge(text) from public, anon, authenticated;
grant execute on function isbndb_purge(text) to service_role;

select cron.schedule('isbndb-cache-cleanup', '35 3 * * *', $$
  delete from isbndb_cache where fetched_at < now() - interval '30 days';
  delete from isbndb_usage where day < current_date - 90;
$$);

-- upsert_media_batch (20261215000000): Open Library yenilemesi ISBNdb kapağını ezmesin.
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
        -- Kitapta ISBNdb kapağı varsa kalır (Open Library kapakları çok yavaş); gelen kapak ol_poster'a yazılır.
        poster_url = case when p_source = 'openlibrary' and media_items.metadata ? 'isbndb_cover'
          then media_items.metadata->>'isbndb_cover'
          else coalesce(nullif(item->>'poster_url', ''), media_items.poster_url)
        end,
        -- YouTube hariç: YouTube verisi her yenilemede kaynaktaki haliyle yazılır (30 gün kuralı).
        genres = case when item->>'type' = 'youtube'
          then coalesce(array(select jsonb_array_elements_text(item->'genres')), '{}')
          else coalesce(nullif(array(select jsonb_array_elements_text(item->'genres')), '{}'), media_items.genres)
        end,
        metadata = media_items.metadata || v_meta
          || case when p_source = 'openlibrary' and media_items.metadata ? 'isbndb_cover'
               and nullif(item->>'poster_url', '') is distinct from media_items.metadata->>'isbndb_cover'
             then jsonb_build_object('ol_poster', nullif(item->>'poster_url', '')) else '{}'::jsonb end,
        updated_at = now()
      where id = v_media_id;
    end if;

    external_id := item->>'external_id';
    media_id := v_media_id;
    return next;
  end loop;
end;
$$;
