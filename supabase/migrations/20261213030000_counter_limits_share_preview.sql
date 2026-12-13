-- Sertleştirme: (A) anonim kullanım sayaçlarına istemci başına hız sınırı, (B) share_preview görünürlük kontrolü.

-- ============================================================ A) track_open / track_events hız sınırı

-- Günlük tuz: yalnızca security definer fonksiyonlar okur (RLS açık, politika yok, yetki yok). Her gün için rastgele
-- bir değer; IP özeti bu tuzla alındığından tuz silindikten sonra geri çözülemez.
create table usage_salt (
  day date primary key,
  salt text not null
);
alter table usage_salt enable row level security;
revoke all on usage_salt from anon, authenticated;

-- Sayaç: anahtar = tek yönlü, tuzlu IP özeti (kapsam öneki ile); dakika başına çağrı sayısı.
create table usage_rate (
  k text not null,
  minute timestamptz not null,
  n int not null default 0,
  primary key (k, minute)
);
alter table usage_rate enable row level security;
revoke all on usage_rate from anon, authenticated;

-- Çağrıya izin var mı? Son p_window içindeki çağrı sayısı p_limit'e ulaştıysa false (sayaç artmaz), değilse
-- bu çağrıyı sayıp true döner. IP bilinmiyorsa her zaman true.
create or replace function usage_rate_ok(p_scope text, p_limit int, p_window interval) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_headers text := nullif(current_setting('request.headers', true), '');
  v_ip text;
  v_salt text;
  v_key text;
  v_count int;
begin
  begin
    -- Cloudflare'ın yazdığı başlık istemci tarafından taklit edilemez; x-forwarded-for'un ilk girdisi edilebilir,
    -- bu yüzden yedek olarak son girdi (vekilin eklediği) kullanılır.
    v_ip := coalesce(
      nullif(trim(v_headers::json ->> 'cf-connecting-ip'), ''),
      nullif(trim(v_headers::json ->> 'x-real-ip'), ''),
      nullif(trim(regexp_replace(coalesce(v_headers::json ->> 'x-forwarded-for', ''), '^.*,', '')), ''));
  exception when others then
    v_ip := null;
  end;
  -- IP bilinmiyorsa sınırlama yapılmaz (herkes tek anahtarda toplanıp sayaç durmasın).
  if v_ip is null then return true; end if;

  insert into usage_salt (day, salt) values (v_day, md5(random()::text || clock_timestamp()::text || random()::text))
  on conflict (day) do nothing;
  select s.salt into v_salt from usage_salt s where s.day = v_day;

  v_key := p_scope || ':' || encode(sha256(convert_to(v_salt || '|' || v_ip, 'utf8')), 'hex');

  select coalesce(sum(u.n), 0) into v_count from usage_rate u
  where u.k = v_key and u.minute > now() - p_window;
  if v_count >= p_limit then return false; end if;

  insert into usage_rate (k, minute, n) values (v_key, date_trunc('minute', now()), 1)
  on conflict (k, minute) do update set n = usage_rate.n + 1;
  return true;
end; $$;
revoke execute on function usage_rate_ok(text, int, interval) from public, anon, authenticated;

-- track_open: istemci günde bir kez gönderir; anahtar başına saatte en fazla 5. Aşılırsa sessizce döner.
create or replace function track_open(p_platform text, p_locale text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not usage_rate_ok('open', 5, interval '1 hour') then return; end if;
  insert into usage_daily (platform, locale, opens)
  values (case when p_platform in ('ios', 'android', 'web') then p_platform else 'web' end,
          case when p_locale = 'en' then 'en' else 'tr' end, 1)
  on conflict (day, platform, locale) do update set opens = usage_daily.opens + 1;
end; $$;
revoke execute on function track_open(text, text) from public;
grant execute on function track_open(text, text) to anon, authenticated;

-- track_events: istemci 30 sn'de bir gönderir; anahtar başına 10 dakikada en fazla 30 çağrı. Aşılırsa sessizce döner.
create or replace function track_events(p_platform text, p_events jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_platform text := case when p_platform in ('ios', 'android', 'web') then p_platform else 'web' end;
  v_day date := (now() at time zone 'utc')::date;
  r record;
  n int := 0;
begin
  if jsonb_typeof(p_events) <> 'object' then return; end if;
  if not usage_rate_ok('events', 30, interval '10 minutes') then return; end if;
  for r in select key, value from jsonb_each(p_events) loop
    n := n + 1;
    exit when n > 40;
    continue when r.key !~ '^[a-z0-9_:./()\[\]-]{1,80}$' or jsonb_typeof(r.value) <> 'number';
    continue when not exists (select 1 from usage_events_daily u where u.day = v_day and u.event = r.key)
      and (select count(distinct u.event) from usage_events_daily u where u.day = v_day) >= 300;
    insert into usage_events_daily (day, event, platform, count)
    values (v_day, r.key, v_platform, least(greatest((r.value)::text::numeric::int, 0), 100))
    on conflict (day, event, platform) do update set count = usage_events_daily.count + excluded.count;
  end loop;
end; $$;
revoke execute on function track_events(text, jsonb) from public;
grant execute on function track_events(text, jsonb) to anon, authenticated;

-- IP özetleri en fazla 2 saat tutulur; eski tuzlar da silinir.
select cron.schedule('usage-rate-purge', '*/5 * * * *', $$
  delete from usage_rate where minute < now() - interval '2 hours';
  delete from usage_salt where day < (now() at time zone 'utc')::date - 1;
$$);

-- ============================================================ B) share_preview görünürlük kontrolü

-- Not: bu projede kaldırılan içerik (admin_remove_reported / moderate-meme) satırdan silinir; "gizli" ya da
-- "denetimde" sütunu yoktur. Engellenen kullanıcı için tek işaret auth.users.banned_until / deleted_at'tir.
-- Uygulama akışları (RLS) ayrıca engelleme ilişkisini (is_blocked_between) uygular; aynı koşul burada oturum açmış
-- ziyaretçi için de uygulanır (anon'da auth.uid() null, etkisiz).
create or replace function share_user_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from auth.users u
    where u.id = p_user and (u.deleted_at is not null or (u.banned_until is not null and u.banned_until > now()))
  );
$$;
revoke execute on function share_user_ok(uuid) from public, anon, authenticated;

create or replace function share_preview(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if p_kind = 'user' then
    select jsonb_build_object(
      'kind', 'user', 'username', p.username, 'name', coalesce(p.display_name, p.username),
      'avatarUrl', p.avatar_url,
      'followers', (select count(*) from follows f where f.following_id = p.id),
      'library', (select count(*) from user_library l where l.user_id = p.id),
      'covers', coalesce((select jsonb_agg(x.poster_url) from (
        select m.poster_url from user_library l join media_items m on m.id = l.media_id
        where l.user_id = p.id and m.poster_url is not null and coalesce(l.rating, 0) >= 8
        order by l.updated_at desc limit 6) x), '[]'::jsonb)
    ) into r from profiles p where lower(p.username) = lower(p_id) and share_user_ok(p.id);
  elsif p_kind = 'list' then
    select jsonb_build_object(
      'kind', 'list', 'title', li.title, 'description', li.description, 'coverUrl', li.cover_url,
      'owner', coalesce(p.display_name, p.username), 'username', p.username,
      'count', (select count(*) from list_items i where i.list_id = li.id),
      'items', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'posterUrl', x.poster_url, 'type', x.type))
        from (select m.title, m.poster_url, m.type from list_items i join media_items m on m.id = i.media_id
              where i.list_id = li.id order by i.position limit 12) x), '[]'::jsonb)
    ) into r from lists li join profiles p on p.id = li.user_id
    where li.id::text = p_id and li.is_public
      and share_user_ok(li.user_id) and not is_blocked_between(auth.uid(), li.user_id);
  elsif p_kind = 'creation' then
    select jsonb_build_object(
      'kind', 'creation', 'title', c.title, 'creationKind', c.kind, 'description', left(c.description, 500),
      'coverUrl', c.cover_url, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'likes', (select count(*) from creation_likes k where k.creation_id = c.id)
    ) into r from creations c join profiles p on p.id = c.user_id
    where c.id::text = p_id and share_user_ok(c.user_id) and not is_blocked_between(auth.uid(), c.user_id);
  elsif p_kind = 'meme' then
    select jsonb_build_object(
      'kind', 'meme', 'imageUrl', x.image_url, 'aspect', x.aspect, 'topText', x.top_text,
      'bottomText', x.bottom_text, 'isClip', (x.clip_youtube_id is not null or x.video_url is not null),
      'hasSpoiler', x.has_spoiler, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'mediaTitle', m.title
    ) into r from memes x join profiles p on p.id = x.user_id left join media_items m on m.id = x.media_id
    where x.id::text = p_id and share_user_ok(x.user_id) and not is_blocked_between(auth.uid(), x.user_id);
  end if;
  return r;
end; $$;
revoke execute on function share_preview(text, text) from public;
grant execute on function share_preview(text, text) to anon, authenticated;
