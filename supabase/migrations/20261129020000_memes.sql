-- İçeriklere bağlı meme / GIF'ler: bir görselin (içeriğin sahne karesi, posteri ya da kendi yüklediğin resim/GIF)
-- üstüne üst ve alt yazı. Görsel + yazı ayrı saklanır, uygulama üst üste çizer (yazı denetlenebilir, değiştirilebilir).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memes', 'memes', true, 5 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "meme yükle (kendi klasörü)" on storage.objects for insert to authenticated
  with check (bucket_id = 'memes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "meme görselini sil (kendi klasörü)" on storage.objects for delete to authenticated
  using (bucket_id = 'memes' and (storage.foldername(name))[1] = auth.uid()::text);

create table memes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  media_id uuid not null references media_items on delete cascade,
  image_url text not null check (char_length(image_url) <= 500),
  aspect real not null default 1.78 check (aspect between 0.3 and 3),
  top_text text check (char_length(top_text) <= 120),
  bottom_text text check (char_length(bottom_text) <= 120),
  has_spoiler boolean not null default false,
  created_at timestamptz not null default now()
);
create index on memes (media_id, created_at desc);
create index on memes (user_id, created_at desc);
create index on memes (created_at desc);

create table meme_likes (
  meme_id uuid not null references memes on delete cascade,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (meme_id, user_id)
);
create index on meme_likes (user_id);

alter table memes enable row level security;
alter table meme_likes enable row level security;
create policy "memeler görünür" on memes for select using (not is_blocked_between(auth.uid(), user_id));
create policy "meme paylaş" on memes for insert with check (auth.uid() = user_id);
create policy "kendi memeni sil" on memes for delete using (auth.uid() = user_id or is_admin());
revoke update on memes from authenticated, anon;
create policy "beğeniler görünür" on meme_likes for select using (true);
create policy "beğen" on meme_likes for insert with check (auth.uid() = user_id);
create policy "beğeniyi geri al" on meme_likes for delete using (auth.uid() = user_id);

-- Görsel yalnızca bizim depomuzdan, TMDB'den ya da o içeriğin kendi posteri / arka planı olabilir
-- (rastgele adreslerle izleme pikseli vb. engellenir). Günde en fazla 30 meme.
create or replace function memes_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare m media_items;
begin
  select * into m from media_items where id = new.media_id;
  if not (
    new.image_url like 'https://rehpwcshcvsrjwgoqccy.supabase.co/storage/v1/object/public/memes/' || new.user_id::text || '/%'
    or new.image_url like 'https://image.tmdb.org/t/p/%'
    or new.image_url = m.poster_url
    or new.image_url = m.metadata->>'backdrop_url'
  ) then
    raise exception 'Bu görsel kullanılamaz';
  end if;
  if (select count(*) from memes where user_id = new.user_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Bugünlük meme sınırına ulaştın; yarın tekrar dene';
  end if;
  new.top_text := nullif(trim(new.top_text), '');
  new.bottom_text := nullif(trim(new.bottom_text), '');
  return new;
end; $$;
create trigger memes_before_insert before insert on memes for each row execute function memes_before_insert();

-- Meme özetleri: içerik sayfası (p_media), tek meme (p_meme) ya da bir kişinin memeleri (p_user).
create or replace function meme_summaries(
  p_media uuid default null, p_meme uuid default null, p_user uuid default null,
  p_limit int default 30, p_before timestamptz default null
)
returns table (
  id uuid, created_at timestamptz, image_url text, aspect real, top_text text, bottom_text text, has_spoiler boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text,
  like_count int, liked_by_me boolean
)
language sql stable security invoker set search_path = public as $$
  select x.id, x.created_at, x.image_url, x.aspect, x.top_text, x.bottom_text, x.has_spoiler,
         p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title,
         (select count(*)::int from meme_likes k where k.meme_id = x.id),
         exists (select 1 from meme_likes k where k.meme_id = x.id and k.user_id = auth.uid())
  from memes x
  join profiles p on p.id = x.user_id
  join media_items m on m.id = x.media_id
  where (p_media is null or x.media_id = p_media)
    and (p_meme is null or x.id = p_meme)
    and (p_user is null or x.user_id = p_user)
    and (p_before is null or x.created_at < p_before)
  order by x.created_at desc
  limit least(p_limit, 100);
$$;
revoke execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz) from public, anon;
grant execute on function meme_summaries(uuid, uuid, uuid, int, timestamptz) to authenticated;

-- Şikâyet: meme de hedef olabilir; yönetici panelinde görseli ve yazısı görünür.
alter table reports drop constraint reports_target_type_check;
alter table reports add constraint reports_target_type_check check (target_type in ('user', 'review', 'reply', 'meme'));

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
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username, mu.display_name, mu.username),
         coalesce(tu.username, ru.username, mu.username),
         rv.body, coalesce(rv.media_id, mm.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         mm.image_url,
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text), '')
  from reports r
  join profiles rp on rp.id = r.reporter_id
  left join profiles tu on r.target_type = 'user' and tu.id = r.target_id
  left join reviews rv on r.target_type = 'review' and rv.id = r.target_id
  left join profiles ru on ru.id = rv.user_id
  left join memes mm on r.target_type = 'meme' and mm.id = r.target_id
  left join profiles mu on mu.id = mm.user_id
  where is_admin() and r.resolved_at is null
  order by r.created_at desc
  limit 200;
$$;
grant execute on function admin_reports() to authenticated;

-- Akışlar: memeler de birer gönderi (Takip ettiklerin + Sana özel).
drop function activity_feed(int, timestamptz);
create function activity_feed(p_limit int default 30, p_before timestamptz default null)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text,
  status library_status, rating smallint, body text, has_spoiler boolean,
  list_id uuid, list_title text, list_count integer, list_covers text[],
  meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text
)
language sql stable security invoker set search_path = public as $$
  with following as (
    select f.following_id as id
    from follows f
    where f.follower_id = auth.uid() and not is_blocked_between(auth.uid(), f.following_id)
  ),
  items as (
    select 'library'::text as kind, l.updated_at as at, l.user_id, l.media_id, l.status, l.rating,
           null::text as body, null::boolean as has_spoiler, null::uuid as list_id, null::uuid as meme_id
    from user_library l
    where l.user_id in (select id from following) and l.source = 'manual'
    union all
    select 'review', r.created_at, r.user_id, r.media_id, null, null, r.body, r.has_spoiler, null, null
    from reviews r
    where r.user_id in (select id from following)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null
    from lists li
    where li.user_id in (select id from following) and li.is_public
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id
    from memes x
    where x.user_id in (select id from following)
  )
  select i.kind, i.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, i.status, i.rating, i.body, i.has_spoiler,
         i.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = i.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(c.poster_url order by c.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = i.list_id and mm.poster_url is not null order by x.position limit 4) c), '{}') end,
         me.id, me.image_url, me.aspect, me.top_text, me.bottom_text
  from items i
  join profiles p on p.id = i.user_id
  join media_items m on m.id = i.media_id
  left join lists li on li.id = i.list_id
  left join memes me on me.id = i.meme_id
  where p_before is null or i.at < p_before
  order by i.at desc
  limit least(p_limit, 100);
$$;
revoke execute on function activity_feed(int, timestamptz) from public, anon;
grant execute on function activity_feed(int, timestamptz) to authenticated;

drop function for_you_feed(int, int);
create function for_you_feed(p_limit int default 30, p_offset int default 0)
returns table (
  kind text, at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  media_id uuid, media_type media_type, media_title text, poster_url text,
  status library_status, rating smallint, body text, has_spoiler boolean,
  list_id uuid, list_title text, list_count integer, list_covers text[],
  meme_id uuid, meme_image text, meme_aspect real, meme_top text, meme_bottom text,
  reason text
)
language sql stable security invoker set search_path = public as $$
  with me as (select auth.uid() as id),
  excluded as (
    select (select id from me) as id
    union select f.following_id from follows f where f.follower_id = (select id from me)
    union select b.blocked_id from blocks b where b.blocker_id = (select id from me)
  ),
  mine as (
    select l.media_id, (coalesce(l.rating, 0) >= 7 or l.status = 'completed') as liked
    from user_library l where l.user_id = (select id from me)
  ),
  neighbours as (
    select o.user_id, count(*) as overlap
    from user_library o
    join mine m on m.media_id = o.media_id and m.liked
    where (coalesce(o.rating, 0) >= 7 or o.status = 'completed')
      and o.user_id not in (select id from excluded)
    group by o.user_id
    having count(*) >= 2
    order by count(*) desc
    limit 200
  ),
  items as (
    select 'review'::text as kind, r.created_at as at, r.user_id, r.media_id, null::library_status as status,
           null::smallint as rating, r.body, r.has_spoiler, null::uuid as list_id, null::uuid as meme_id
    from reviews r
    where r.created_at > now() - interval '90 days' and r.user_id not in (select id from excluded)
    union all
    select 'library', l.updated_at, l.user_id, l.media_id, l.status, l.rating, null, null, null, null
    from user_library l
    where l.updated_at > now() - interval '90 days' and l.rating >= 8 and l.source = 'manual'
      and l.user_id not in (select id from excluded)
    union all
    select 'list', li.created_at, li.user_id,
           (select i.media_id from list_items i where i.list_id = li.id order by i.position limit 1),
           null, null, li.description, null, li.id, null
    from lists li
    where li.is_public and li.created_at > now() - interval '90 days'
      and li.user_id not in (select id from excluded)
      and exists (select 1 from list_items i where i.list_id = li.id)
    union all
    select 'meme', x.created_at, x.user_id, x.media_id, null, null, null, x.has_spoiler, null, x.id
    from memes x
    where x.created_at > now() - interval '90 days' and x.user_id not in (select id from excluded)
  ),
  scored as (
    select i.*,
           exists (select 1 from mine m where m.media_id = i.media_id) as in_mine,
           n.overlap,
           power(0.5, extract(epoch from now() - i.at) / (14 * 86400.0))
             * (1
                + case when exists (select 1 from mine m where m.media_id = i.media_id) then 2 else 0 end
                + coalesce(least(n.overlap, 5) * 0.3, 0)
                + case when i.kind in ('review', 'meme') then 0.5 else 0 end) as score
    from items i
    left join neighbours n on n.user_id = i.user_id
  ),
  capped as (
    select s.*, row_number() over (partition by s.user_id order by s.score desc) as nth from scored s
  )
  select c.kind, c.at, p.id, p.username, p.display_name, p.avatar_url,
         m.id, m.type, m.title, m.poster_url, c.status, c.rating, c.body, c.has_spoiler,
         c.list_id, li.title,
         (select count(*)::int from list_items x where x.list_id = c.list_id),
         case when li.cover_url is not null then array[li.cover_url] else
         coalesce((select array_agg(q.poster_url order by q.position) from (
           select mm.poster_url, x.position from list_items x join media_items mm on mm.id = x.media_id
           where x.list_id = c.list_id and mm.poster_url is not null order by x.position limit 4) q), '{}') end,
         me2.id, me2.image_url, me2.aspect, me2.top_text, me2.bottom_text,
         case when c.in_mine then 'Kütüphanende de var'
              when c.overlap is not null then 'Zevkiniz benziyor'
              else 'Toplulukta yeni' end
  from capped c
  join profiles p on p.id = c.user_id
  join media_items m on m.id = c.media_id
  left join lists li on li.id = c.list_id
  left join memes me2 on me2.id = c.meme_id
  where c.nth <= 3 and not is_blocked_between(auth.uid(), c.user_id)
  order by c.score desc, c.at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0);
$$;
revoke execute on function for_you_feed(int, int) from public, anon;
grant execute on function for_you_feed(int, int) to authenticated;
