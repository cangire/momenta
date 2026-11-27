-- 1) İstatistikler ve yıl özeti  2) Moderasyon (yöneticiler şikâyetleri görür, yorum/cevap siler, kapatır)

-- ---------------------------------------------------------------- İstatistikler
create or replace function my_stats(p_year int default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with lib as (
    select l.*, m.type, m.title, m.poster_url, m.genres, m.metadata
    from user_library l join media_items m on m.id = l.media_id
    where l.user_id = auth.uid()
  )
  select jsonb_build_object(
    'by_type', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', type, 'completed', completed, 'in_progress', in_progress, 'planned', planned, 'avg_rating', avg_rating))
      from (
        select type,
               count(*) filter (where status = 'completed') as completed,
               count(*) filter (where status = 'in_progress') as in_progress,
               count(*) filter (where status = 'planned') as planned,
               round(avg(rating)::numeric, 1) as avg_rating
        from lib group by type order by count(*) desc
      ) t), '[]'::jsonb),
    'game_minutes', coalesce((select sum(playtime_minutes) from lib where type = 'game'), 0),
    'movie_minutes', coalesce((
      select sum((metadata->>'runtime_minutes')::int) from lib
      where type = 'movie' and status = 'completed' and metadata->>'runtime_minutes' ~ '^\d+$'), 0),
    'episodes', coalesce((
      select sum(progress_episode) from lib where type in ('tv', 'anime') and progress_episode > 0), 0),
    'top_genres', coalesce((
      select jsonb_agg(jsonb_build_object('genre', g, 'count', n))
      from (
        select g, count(*) as n from lib, unnest(genres) g
        where status = 'completed' or rating >= 7
        group by g order by n desc limit 8
      ) t), '[]'::jsonb),
    'ratings', coalesce((
      select jsonb_object_agg(rating, n) from (select rating, count(*) as n from lib where rating is not null group by rating) t
    ), '{}'::jsonb),
    'top_rated', coalesce((
      select jsonb_agg(jsonb_build_object('id', media_id, 'type', type, 'title', title, 'poster_url', poster_url, 'rating', rating))
      from (select media_id, type, title, poster_url, rating from lib where rating is not null
            order by rating desc, updated_at desc limit 10) t), '[]'::jsonb),
    'year', coalesce((
      select jsonb_agg(jsonb_build_object('type', type, 'count', n))
      from (
        select type, count(*) as n from lib
        where status = 'completed'
          and extract(year from updated_at) = coalesce(p_year, extract(year from now())::int)
        group by type order by n desc
      ) t), '[]'::jsonb),
    'total', (select count(*) from lib)
  );
$$;
grant execute on function my_stats(int) to authenticated;

-- ---------------------------------------------------------------- Moderasyon
create table admins (
  user_id uuid primary key references profiles on delete cascade,
  created_at timestamptz not null default now()
);
alter table admins enable row level security;
insert into admins (user_id) select id from profiles where username = 'cangire' on conflict do nothing;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;
grant execute on function is_admin() to authenticated;

create policy "yönetici şikâyetleri görür" on reports for select using (is_admin());
create policy "yönetici şikâyeti kapatır" on reports for update using (is_admin()) with check (is_admin());
create policy "yönetici yorumu siler" on reviews for delete using (is_admin());
create policy "yönetici cevabı siler" on review_replies for delete using (is_admin());

-- Açık şikâyetler, şikâyet edenle ve hedefin özetiyle (yorum metni / kullanıcı adı).
create or replace function admin_reports()
returns table (
  id uuid, created_at timestamptz, reason text, target_type text, target_id uuid,
  reporter text, target_user text, target_username text, review_body text, review_media uuid, report_count int
)
language sql stable security invoker set search_path = public as $$
  select r.id, r.created_at, r.reason, r.target_type, r.target_id,
         coalesce(rp.display_name, rp.username),
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username),
         coalesce(tu.username, ru.username),
         rv.body, rv.media_id,
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null)
  from reports r
  join profiles rp on rp.id = r.reporter_id
  left join profiles tu on r.target_type = 'user' and tu.id = r.target_id
  left join reviews rv on r.target_type = 'review' and rv.id = r.target_id
  left join profiles ru on ru.id = rv.user_id
  where is_admin() and r.resolved_at is null
  order by r.created_at desc
  limit 200;
$$;
grant execute on function admin_reports() to authenticated;
