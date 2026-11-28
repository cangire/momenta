-- "Sizden gelenler": kullanıcıların kendi yaptıkları (makale, kısa film, dizi, animasyon, bağımsız oyun) +
-- herhangi bir içeriğe bağlı olmayan GIF / memeler. Yorumlar ve eleştiriler (üretici geliştirsin diye ayrı işaretli).
-- Paylaşım ve yorumlar yalnızca sunucu fonksiyonlarından yazılır: metin önce yapay zekâ ile dil denetiminden geçer.

-- 1) Bağımsız GIF / meme: içerik zorunlu değil.
alter table memes alter column media_id drop not null;

-- 2) Eserler
create type creation_kind as enum ('article', 'film', 'series', 'animation', 'game');

create table creations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  kind creation_kind not null,
  title text not null check (char_length(title) between 2 and 120),
  -- Üretici konuyu / ne yaptığını anlatır.
  description text not null check (char_length(description) between 10 and 2000),
  -- Makalenin kendisi (diğer türlerde boş).
  body text check (char_length(body) <= 20000),
  cover_url text check (char_length(cover_url) <= 500),
  -- Video (YouTube, Vimeo), oyun (itch.io, Steam) vb. bağlantısı.
  link_url text check (link_url ~ '^https://' and char_length(link_url) <= 500),
  has_spoiler boolean not null default false,
  created_at timestamptz not null default now()
);
create index on creations (created_at desc);
create index on creations (user_id, created_at desc);
create index on creations (kind, created_at desc);

create table creation_likes (
  creation_id uuid not null references creations on delete cascade,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (creation_id, user_id)
);
create index on creation_likes (user_id);

-- 3) Yorumlar (eserlere ve memelere); eleştiri / öneri ayrı işaretlenir.
create table comments (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('creation', 'meme')),
  target_id uuid not null,
  user_id uuid not null references profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  is_critique boolean not null default false,
  created_at timestamptz not null default now()
);
create index on comments (target_type, target_id, created_at);
create index on comments (user_id, created_at desc);

alter table creations enable row level security;
alter table creation_likes enable row level security;
alter table comments enable row level security;
create policy "eserler görünür" on creations for select using (not is_blocked_between(auth.uid(), user_id));
create policy "kendi eserini sil" on creations for delete using (auth.uid() = user_id or is_admin());
revoke insert, update on creations from authenticated, anon;
create policy "eser beğenileri görünür" on creation_likes for select using (true);
create policy "eseri beğen" on creation_likes for insert with check (auth.uid() = user_id);
create policy "beğeniyi geri al" on creation_likes for delete using (auth.uid() = user_id);
create policy "yorumlar görünür" on comments for select using (not is_blocked_between(auth.uid(), user_id));
create policy "kendi yorumunu sil" on comments for delete using (auth.uid() = user_id or is_admin());
revoke insert, update on comments from authenticated, anon;

-- Hedef silinince yorumları da gitsin.
create or replace function delete_target_comments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from comments where target_type = tg_argv[0] and target_id = old.id;
  return old;
end; $$;
create trigger creations_delete_comments after delete on creations
  for each row execute function delete_target_comments('creation');
create trigger memes_delete_comments after delete on memes
  for each row execute function delete_target_comments('meme');

-- Yeni yorum: esere / memeye sahip olana bildirim.
create or replace function on_comment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; title text; link text;
begin
  if new.target_type = 'creation' then
    select user_id, creations.title into owner, title from creations where id = new.target_id;
    link := '/creation/' || new.target_id;
  else
    select user_id, 'memen' into owner, title from memes where id = new.target_id;
    link := '/meme/' || new.target_id;
  end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end,
    coalesce(title, '') || ': ' || new.body, link);
  return new;
end; $$;
create trigger comments_notify after insert on comments for each row execute function on_comment_notify();

-- 4) Kapak / GIF görselleri
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creations', 'creations', true, 8 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
create policy "eser görseli yükle (kendi klasörü)" on storage.objects for insert to authenticated
  with check (bucket_id = 'creations' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "eser görselini sil (kendi klasörü)" on storage.objects for delete to authenticated
  using (bucket_id = 'creations' and (storage.foldername(name))[1] = auth.uid()::text);

-- 5) Okuma fonksiyonları
drop function meme_summaries(uuid, uuid, uuid, int, timestamptz);
create function meme_summaries(
  p_media uuid default null, p_meme uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null
)
returns table (
  id uuid, created_at timestamptz, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text,
  like_count int, liked_by_me boolean, comment_count int
)
language sql stable security invoker set search_path = public as $$
  select x.id, x.created_at, x.image_url, x.aspect, x.top_text, x.bottom_text, x.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title,
         (select count(*)::int from meme_likes k where k.meme_id = x.id),
         exists (select 1 from meme_likes k where k.meme_id = x.id and k.user_id = auth.uid()),
         (select count(*)::int from comments c where c.target_type = 'meme' and c.target_id = x.id)
  from memes x
  join profiles p on p.id = x.user_id
  left join media_items m on m.id = x.media_id
  where (p_media is null or x.media_id = p_media)
    and (p_meme is null or x.id = p_meme)
    and (p_user is null or x.user_id = p_user)
    and (p_before is null or x.created_at < p_before)
  order by x.created_at desc
  limit least(p_limit, 100);
$$;

create or replace function creation_summaries(
  p_kind creation_kind default null, p_creation uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null
)
returns table (
  id uuid, created_at timestamptz, kind creation_kind, title text, description text, body text,
  cover_url text, link_url text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  like_count int, liked_by_me boolean, comment_count int, critique_count int
)
language sql stable security invoker set search_path = public as $$
  select c.id, c.created_at, c.kind, c.title, c.description,
         case when p_creation is not null then c.body else left(c.body, 300) end,
         c.cover_url, c.link_url, c.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         (select count(*)::int from creation_likes k where k.creation_id = c.id),
         exists (select 1 from creation_likes k where k.creation_id = c.id and k.user_id = auth.uid()),
         (select count(*)::int from comments x where x.target_type = 'creation' and x.target_id = c.id),
         (select count(*)::int from comments x where x.target_type = 'creation' and x.target_id = c.id and x.is_critique)
  from creations c
  join profiles p on p.id = c.user_id
  where (p_kind is null or c.kind = p_kind)
    and (p_creation is null or c.id = p_creation)
    and (p_user is null or c.user_id = p_user)
    and (p_before is null or c.created_at < p_before)
  order by c.created_at desc
  limit least(p_limit, 100);
$$;

create or replace function comment_list(p_type text, p_target uuid)
returns table (
  id uuid, created_at timestamptz, body text, is_critique boolean,
  user_id uuid, username text, display_name text, avatar_url text
)
language sql stable security invoker set search_path = public as $$
  select c.id, c.created_at, c.body, c.is_critique, p.id, p.username, p.display_name, p.avatar_url
  from comments c join profiles p on p.id = c.user_id
  where c.target_type = p_type and c.target_id = p_target
  order by c.created_at
  limit 500;
$$;
revoke execute on function creation_summaries(creation_kind, uuid, uuid, int, timestamptz), comment_list(text, uuid),
  meme_summaries(uuid, uuid, uuid, int, timestamptz) from public, anon;
grant execute on function creation_summaries(creation_kind, uuid, uuid, int, timestamptz), comment_list(text, uuid),
  meme_summaries(uuid, uuid, uuid, int, timestamptz) to authenticated;

-- 6) Şikâyet: eser ve yorum da hedef olabilir.
alter table reports drop constraint reports_target_type_check;
alter table reports add constraint reports_target_type_check
  check (target_type in ('user', 'review', 'reply', 'meme', 'creation', 'comment'));

drop function admin_reports();
create function admin_reports()
returns table (
  id uuid, created_at timestamptz, reason text, target_type text, target_id uuid,
  reporter text, target_user text, target_username text, review_body text, review_media uuid, report_count int,
  meme_image text, meme_text text
)
language sql stable security invoker set search_path = public as $$
  select r.id, r.created_at, r.reason, r.target_type, r.target_id,
         coalesce(rp.display_name, rp.username),
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username, mu.display_name, mu.username,
                  cu.display_name, cu.username, ou.display_name, ou.username),
         coalesce(tu.username, ru.username, mu.username, cu.username, ou.username),
         coalesce(rv.body, co.body, cr.title || ' — ' || left(cr.description, 300)),
         coalesce(rv.media_id, mm.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url),
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text), '')
  from reports r
  join profiles rp on rp.id = r.reporter_id
  left join profiles tu on r.target_type = 'user' and tu.id = r.target_id
  left join reviews rv on r.target_type = 'review' and rv.id = r.target_id
  left join profiles ru on ru.id = rv.user_id
  left join memes mm on r.target_type = 'meme' and mm.id = r.target_id
  left join profiles mu on mu.id = mm.user_id
  left join creations cr on r.target_type = 'creation' and cr.id = r.target_id
  left join profiles cu on cu.id = cr.user_id
  left join comments co on r.target_type = 'comment' and co.id = r.target_id
  left join profiles ou on ou.id = co.user_id
  where is_admin() and r.resolved_at is null
  order by r.created_at desc
  limit 200;
$$;
grant execute on function admin_reports() to authenticated;
