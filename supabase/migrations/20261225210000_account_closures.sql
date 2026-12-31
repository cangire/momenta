-- Hesap dondurma (7 / 30 gün) ve kapatma. Kararı yalnızca yönetici verir.
-- * Kişi giriş yapamaz, açık oturumları kapanır; profili ve içerikleri kimseye görünmez. Yeniden açılınca hepsi döner.
-- * Kapatılan hesap 30 gün itiraz için durur, sonra storage-cleanup gece işi siler.
-- * Kapatılan hesabın e-postasının anahtarlı, geri çevrilemez özeti 1 yıl tutulur: aynı adresle yeni hesap açılamaz.

create table account_closures (
  user_id uuid primary key references profiles on delete cascade,
  -- null: kalıcı kapatma
  until timestamptz,
  created_at timestamptz not null default now()
);
alter table account_closures enable row level security;
create policy "yönetici kapalı hesapları görür" on account_closures for select using (is_admin());

create table blocked_emails (
  email_hash text primary key,
  created_at timestamptz not null default now()
);
-- Politika yok: yalnızca aşağıdaki fonksiyonlar.
alter table blocked_emails enable row level security;
revoke all on blocked_emails from anon, authenticated;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'email_hash_key')
where not exists (select 1 from vault.secrets where name = 'email_hash_key');

-- API'ye açık olmayan şema: kapalı hesapların listesi dışarıdan istenemesin, politikalar yine de kullanabilsin.
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.closed_account_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select user_id from account_closures where until is null or until > now();
$$;
create or replace function private.is_account_closed(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from account_closures where user_id = p_user and (until is null or until > now()));
$$;
revoke execute on function private.closed_account_ids() from public;
revoke execute on function private.is_account_closed(uuid) from public;
grant execute on function private.closed_account_ids() to anon, authenticated, service_role;
grant execute on function private.is_account_closed(uuid) to anon, authenticated, service_role;

-- Görünürlük: var olan kurallara ek (restrictive). Liste sorgu başına bir kez okunur, satır başına değil.
do $$
declare x text[];
begin
  foreach x slice 1 in array array[
    ['profiles', 'id'], ['posts', 'user_id'], ['memes', 'user_id'], ['creations', 'user_id'], ['comments', 'user_id'],
    ['reviews', 'user_id'], ['review_replies', 'user_id'], ['lists', 'user_id'], ['user_library', 'user_id'], ['reposts', 'user_id']]
  loop
    execute format('create policy "kapalı hesap görünmez" on %I as restrictive for select using (
      %I not in (select private.closed_account_ids()) or %I = (select auth.uid()) or (select is_admin()))', x[1], x[2], x[2]);
  end loop;
end $$;

-- Kuralların dışında kalan (security definer) yollar.
create or replace function can_see_user(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_blocked_between(auth.uid(), p_user)
    and (p_user = auth.uid() or not private.is_account_closed(p_user))
    and (p_user = auth.uid()
      or not coalesce((select is_private from profiles where id = p_user), false)
      or exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = p_user));
$$;
create or replace function comment_previews(p_items jsonb)
returns table (
  k text, total int, guarded boolean, id uuid, body text, created_at timestamptz,
  user_id uuid, username text, display_name text, avatar_url text,
  attachment text
)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 100
  ),
  tg as (
    select r.k, r.t, x.id,
           case r.t when 'library' then (select l.media_id from user_library l where l.id = x.id)
                    when 'post' then (select g.media_id from posts g where g.id = x.id) end as media_id
    from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
    where r.t in ('library', 'meme', 'creation', 'post')
      -- Gizli hesabın ya da kilitli gönderinin yorumları yalnızca görebilene.
      and can_see_user(x.owner)
      and (r.t <> 'post' or can_see_post(x.id))
  ),
  visible as (
    select tg.k, tg.t, tg.media_id, c.*
    from tg join comments c on c.target_type = tg.t and c.target_id = tg.id
    where not is_blocked_between(auth.uid(), c.user_id)
      and c.user_id not in (select private.closed_account_ids())
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = c.user_id)
  ),
  -- Önizlemede yalnızca ana yorumlar (cevaplar bağlamından kopuk görünür); toplam sayı cevaplar dahil.
  ranked as (
    select v.*,
           case when v.parent_id is null
                then row_number() over (partition by v.k, v.parent_id is null order by v.created_at desc) end as nth,
           count(*) over (partition by v.k)::int as total
    from visible v
  )
  select r.k, r.total,
         r.media_id is not null and not exists (
           select 1 from user_library v where v.user_id = auth.uid() and v.media_id = r.media_id and v.status = 'completed'),
         r.id, r.body, r.created_at, p.id, p.username, p.display_name, p.avatar_url,
         case when r.gif is not null then r.gif->>'kind' when r.meme_id is not null then 'meme' end
  from ranked r join profiles p on p.id = r.user_id
  where r.nth <= 2
  order by r.k, r.created_at;
$$;

-- Kişi önerileri: fonksiyonun gövdesi başka dallarda da değişiyor; eski bir kopyayla ezmemek için yürürlükteki
-- tanıma tek koşul eklenir.
do $$
declare
  def text := pg_get_functiondef('public.suggest_people(int)'::regprocedure);
  mark constant text := 'and p.username is not null';
begin
  if (length(def) - length(replace(def, mark, ''))) / length(mark) <> 1 then
    raise exception 'suggest_people beklenen biçimde değil';
  end if;
  execute replace(def, mark, mark || ' and p.id not in (select private.closed_account_ids())');
end $$;
create or replace function featured_creations(p_limit int default 8)
returns table (placement_id uuid, creation_id uuid, title text, kind text, cover_url text, username text,
               display_name text)
language sql volatile security definer set search_path = public as $$
  with taste as (
    select m.type, m.genres
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = auth.uid() and (coalesce(l.rating, 0) >= 7 or l.status in ('completed', 'planned', 'in_progress'))
    order by l.updated_at desc
    limit 300
  ),
  my_types as (select distinct type from taste),
  my_genres as (select distinct g from taste, unnest(taste.genres) g)
  select s.id, c.id, c.title, c.kind::text, c.cover_url, p.username, p.display_name
  from sponsored_placements s
  join creations c on c.id = s.creation_id
  join profiles p on p.id = c.user_id
  where p.id not in (select private.closed_account_ids()) and s.active and s.status = 'approved' and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
  order by (1 + case when exists (select 1 from my_types t where t.type = any (s.target_types)) then 2 else 0 end)
           * (1 + (select count(*) from my_genres mg where mg.g = any (s.target_genres)))
           * random() desc
  limit least(p_limit, 12);
$$;
create or replace function block_under13()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and exists (select 1 from age_checks where user_id = auth.uid() and band = 'under13') then
    raise exception 'under13' using errcode = '42501';
  end if;
  -- Kapatılan / dondurulan hesabın elindeki son oturum anahtarı süresi dolana kadar yazamasın.
  if auth.uid() is not null and private.is_account_closed(auth.uid()) then
    raise exception 'account_closed' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Kapalı hesaba bildirim gitmez.
create or replace function notify(p_user uuid, p_actor uuid, p_kind text, p_title text, p_body text, p_url text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_user is null or p_user = p_actor or is_blocked_between(p_user, p_actor) or private.is_account_closed(p_user) then
    return;
  end if;
  insert into notifications (user_id, actor_id, kind, title, body, url)
  values (p_user, p_actor, p_kind, p_title, left(p_body, 180), p_url);
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
    body := '{}'::jsonb,
    headers := internal_headers()
  );
end;
$$;

-- ---------------------------------------------------------------- E-posta engeli
create or replace function private.email_hash(p_email text) returns text
language sql stable security definer set search_path = public, extensions as $$
  -- "ad+etiket@x" ile "ad@x" aynı kutudur.
  select encode(hmac(regexp_replace(lower(trim(p_email)), '\+[^@]*@', '@'),
    (select decrypted_secret from vault.decrypted_secrets where name = 'email_hash_key'), 'sha256'), 'hex');
$$;
revoke all on function private.email_hash(text) from public;

create or replace function block_closed_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is not null and exists (select 1 from blocked_emails where email_hash = private.email_hash(new.email)) then
    raise exception 'email_blocked';
  end if;
  return new;
end; $$;
revoke all on function block_closed_email() from public, anon, authenticated;
create trigger block_closed_email before insert or update of email on auth.users
  for each row execute function block_closed_email();

-- ---------------------------------------------------------------- Kapat / aç
create or replace function close_account(p_user uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare
  en boolean := is_en(p_user);
  mail text;
begin
  -- Bildirim önce: kapandıktan sonra bu hesaba bildirim gitmez.
  if p_days is null then
    perform notify(p_user, null, 'moderation',
      case when en then 'Your account has been closed' else 'Hesabın kapatıldı' end,
      case when en then 'Reason: violating the community guidelines. You can appeal within 30 days: destek@mymomenta.app'
           else 'Neden: topluluk kurallarına aykırı davranış. 30 gün içinde itiraz edebilirsin: destek@mymomenta.app' end, null);
  else
    perform notify(p_user, null, 'moderation',
      case when en then format('Your account is suspended for %s days', p_days) else format('Hesabın %s gün donduruldu', p_days) end,
      case when en then 'Reason: violating the community guidelines. To appeal: destek@mymomenta.app'
           else 'Neden: topluluk kurallarına aykırı davranış. İtiraz için: destek@mymomenta.app' end, null);
  end if;
  insert into account_closures (user_id, until) values (p_user, now() + make_interval(days => p_days))
  on conflict (user_id) do update set until = excluded.until, created_at = now();
  update auth.users set banned_until = coalesce(now() + make_interval(days => p_days), now() + interval '100 years')
  where id = p_user returning email into mail;
  delete from auth.sessions where user_id = p_user;
  if p_days is null and mail is not null then
    insert into blocked_emails (email_hash) values (private.email_hash(mail)) on conflict do nothing;
  end if;
end; $$;
revoke all on function close_account(uuid, int) from public, anon, authenticated;

create or replace function admin_reopen_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare mail text;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  delete from account_closures where user_id = p_user;
  if not found then raise exception 'Hesap kapalı değil'; end if;
  update auth.users set banned_until = null where id = p_user returning email into mail;
  if mail is not null then delete from blocked_emails where email_hash = private.email_hash(mail); end if;
  insert into moderation_log (target_type, target_id, target_user, action, snapshot, by_admin)
  values ('user', p_user, p_user, 'reopened', '{}', true);
  if is_en(p_user) then
    perform notify(p_user, null, 'moderation', 'Your account is open again', 'You can sign in; your content is visible again.', null);
  else
    perform notify(p_user, null, 'moderation', 'Hesabın yeniden açıldı', 'Giriş yapabilirsin; içeriklerin yeniden görünüyor.', null);
  end if;
end; $$;
revoke execute on function admin_reopen_account(uuid) from public, anon;
grant execute on function admin_reopen_account(uuid) to authenticated;

create or replace function admin_closed_accounts()
returns table (user_id uuid, username text, display_name text, until timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.user_id, p.username, p.display_name, c.until, c.created_at
  from account_closures c join profiles p on p.id = c.user_id
  where is_admin() and (c.until is null or c.until > now())
  order by c.created_at desc;
$$;
revoke execute on function admin_closed_accounts() from public, anon;
grant execute on function admin_closed_accounts() to authenticated;

alter table moderation_log drop constraint moderation_log_action_check;
alter table moderation_log add constraint moderation_log_action_check
  check (action in ('removed', 'spoiler', 'unlinked', 'warned', 'muted', 'frozen', 'closed', 'reopened'));

-- Yaptırım artık her şikâyet türünde (içeriğin sahibine) ve hesap dondurma / kapatmayla.
create or replace function admin_sanction(p_report uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r reports;
  who uuid;
  en boolean;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_action is null or p_action not in ('warn', 'mute', 'freeze7', 'freeze30', 'close') then raise exception 'Geçersiz işlem'; end if;
  select * into r from reports where id = p_report and resolved_at is null;
  if r.id is null then raise exception 'Şikâyet bulunamadı'; end if;
  if r.target_type = 'user' then who := r.target_id;
  elsif r.target_type in ('message', 'group_message') then
    select sender_id into who from reported_messages where report_id = r.id;
  else
    execute format('select user_id from %I where id = $1', case r.target_type
      when 'review' then 'reviews' when 'reply' then 'review_replies' when 'comment' then 'comments'
      when 'meme' then 'memes' when 'creation' then 'creations' when 'post' then 'posts' when 'poll' then 'polls' end)
      into who using r.target_id;
  end if;
  if who is null or not exists (select 1 from profiles where id = who) then raise exception 'Kişi bulunamadı'; end if;
  if exists (select 1 from admins where user_id = who) then raise exception 'Yöneticiye yaptırım uygulanamaz'; end if;
  en := is_en(who);
  if p_action in ('freeze7', 'freeze30', 'close') then
    perform close_account(who, case p_action when 'freeze7' then 7 when 'freeze30' then 30 end);
  elsif p_action = 'mute' then
    insert into message_mutes (user_id, until) values (who, now() + interval '7 days')
    on conflict (user_id) do update set until = excluded.until, created_at = now();
    perform notify(who, null, 'moderation',
      case when en then 'You can''t send messages for 7 days' else '7 gün mesaj gönderemeyeceksin' end,
      case when en then 'Your messages were found to violate the community guidelines. If you think this is a mistake, write to us.'
           else 'Mesajların topluluk kurallarına aykırı bulundu. Hata olduğunu düşünüyorsan bize yaz.' end, null);
  else
    perform notify(who, null, 'moderation',
      case when en then 'Warning: community guidelines' else 'Uyarı: topluluk kuralları' end,
      case when en then 'You were found to have violated the community guidelines. If it happens again, your account may be restricted.'
           else 'Topluluk kurallarına aykırı davrandığın tespit edildi. Tekrarlanırsa hesabın kısıtlanabilir.' end, null);
  end if;
  insert into moderation_log (report_id, target_type, target_id, target_user, action, reason, snapshot, by_admin)
  values (r.id, r.target_type, r.target_id, who, case p_action when 'mute' then 'muted' when 'warn' then 'warned' when 'close' then 'closed' else 'frozen' end, r.reason, '{}', true);
  -- İçerik yaptırımdan sonra da kaldırılabilsin diye o şikâyet açık kalır.
  if r.target_type in ('user', 'message') then
    update reports set resolved_at = now() where target_id = r.target_id and resolved_at is null;
  end if;
end; $$;

-- ---------------------------------------------------------------- Süresi dolanlar
-- Kapatılalı 30 günü geçen hesaplar (storage-cleanup siler).
create or replace function expired_closures() returns setof uuid
language sql stable security definer set search_path = public as $$
  select user_id from account_closures where until is null and created_at < now() - interval '30 days' limit 50;
$$;
revoke all on function expired_closures() from public, anon, authenticated;
grant execute on function expired_closures() to service_role;

select cron.schedule('account-closure-purge', '25 3 * * *', $$
  delete from account_closures where until < now();
  delete from blocked_emails where created_at < now() - interval '1 year';
$$);
