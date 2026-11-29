-- Üretici tarafı:
-- 1) Takipçilere yeni eser bildirimi: biri eser paylaşınca onu takip edenlere "… yeni bir eser paylaştı".
-- 2) Eser görüntülenmeleri: kişi başı günde bir sayılır (panelde "kaç kişi gördü").
-- 3) Üretici paneli: kişinin bütün eserleri için görüntülenme, beğeni, yorum / eleştiri, kütüphaneye ekleyen ve
--    öne çıkarma sonuçları; toplam takipçi.

-- 1) Takipçi bildirimi (tek seferde; send-push bir kez dürtülür).
create or replace function on_creation_notify_followers() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  n int;
  who text := display_name_of(new.user_id);
begin
  insert into notifications (user_id, actor_id, kind, title, body, url)
  select f.follower_id, new.user_id, 'creation',
         who || ' yeni bir eser paylaştı',
         left(new.title || ' · ' || new.description, 180),
         '/creation/' || new.id
  from follows f
  where f.following_id = new.user_id
    and not is_blocked_between(f.follower_id, new.user_id)
  limit 5000;
  get diagnostics n = row_count;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return new;
end; $$;
create trigger creations_notify_followers after insert on creations
  for each row execute function on_creation_notify_followers();

-- 2) Görüntülenmeler
create table creation_views (
  creation_id uuid not null references creations on delete cascade,
  viewer_id uuid not null references profiles on delete cascade,
  day date not null default current_date,
  primary key (creation_id, viewer_id, day)
);
create index on creation_views (creation_id, day);
alter table creation_views enable row level security;
-- Doğrudan okunmaz / yazılmaz: yalnızca aşağıdaki fonksiyonlar.

create or replace function log_creation_view(p_creation uuid) returns void
language sql security definer set search_path = public as $$
  insert into creation_views (creation_id, viewer_id)
  select p_creation, auth.uid()
  where auth.uid() is not null
    and exists (select 1 from creations c where c.id = p_creation and c.user_id <> auth.uid())
  on conflict do nothing;
$$;
revoke execute on function log_creation_view(uuid) from public, anon;
grant execute on function log_creation_view(uuid) to authenticated;

-- 3) Üretici paneli
create or replace function my_creator_stats()
returns table (
  creation_id uuid, title text, kind text, cover_url text, created_at timestamptz, release_date date,
  views int, views_7d int, likes int, comments int, critiques int, in_library int,
  promo_status text, promo_ends_at timestamptz, promo_views int, promo_clicks int, followers int
)
language sql stable security definer set search_path = public as $$
  select c.id, c.title, c.kind::text, c.cover_url, c.created_at, c.release_date,
         (select count(*)::int from creation_views v where v.creation_id = c.id),
         (select count(*)::int from creation_views v where v.creation_id = c.id and v.day > current_date - 7),
         (select count(*)::int from creation_likes l where l.creation_id = c.id),
         (select count(*)::int from comments k where k.target_type = 'creation' and k.target_id = c.id and not k.is_critique),
         (select count(*)::int from comments k where k.target_type = 'creation' and k.target_id = c.id and k.is_critique),
         (select count(*)::int from user_library ul where c.media_id is not null and ul.media_id = c.media_id),
         s.status, s.ends_at,
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'view'),
         (select count(*)::int from ad_events e where e.placement_id = s.id and e.kind = 'click'),
         (select count(*)::int from follows f where f.following_id = auth.uid())
  from creations c
  left join lateral (
    select sp.id, sp.status, sp.ends_at from sponsored_placements sp
    where sp.creation_id = c.id order by sp.created_at desc limit 1
  ) s on true
  where c.user_id = auth.uid()
  order by c.created_at desc;
$$;
revoke execute on function my_creator_stats() from public, anon;
grant execute on function my_creator_stats() to authenticated;
