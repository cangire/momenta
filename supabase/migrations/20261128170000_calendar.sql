-- Takvim: kütüphanelerdeki içeriklerin yaklaşan tarihleri (vizyon, dijital çıkış, sıradaki bölüm, yeni sezon,
-- oyun çıkışı). Her sabah release-calendar işi tazeler ve günü gelenler için bildirim yazar.

create table media_events (
  media_id uuid not null references media_items on delete cascade,
  kind text not null check (kind in ('release', 'episode', 'season')),
  event_date date not null,
  label text not null,
  notified boolean not null default false,
  primary key (media_id, kind, event_date)
);
create index on media_events (event_date);
alter table media_events enable row level security;
create policy "takvim olaylarını gör" on media_events for select to authenticated using (true);

create table media_event_checks (
  media_id uuid primary key references media_items on delete cascade,
  checked_at timestamptz not null default now()
);
alter table media_event_checks enable row level security;

-- Benim takvimim: kütüphanemdeki içeriklerin dünden itibaren 6 ay içindeki olayları.
create or replace function my_calendar()
returns table (
  media_id uuid,
  media_type media_type,
  title text,
  poster_url text,
  status library_status,
  kind text,
  event_date date,
  label text
)
language sql
stable
security invoker
set search_path = public
as $$
  select m.id, m.type, m.title, m.poster_url, l.status, e.kind, e.event_date, e.label
  from user_library l
  join media_events e on e.media_id = l.media_id
  join media_items m on m.id = l.media_id
  where l.user_id = auth.uid()
    and e.event_date between current_date - 1 and current_date + 180
    and l.status <> 'dropped'
  order by e.event_date, m.title
  limit 300;
$$;
grant execute on function my_calendar() to authenticated;

-- Her sabah 04:00 UTC (07:00 TR).
select cron.schedule(
  'release-calendar',
  '0 4 * * *',
  $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/release-calendar',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
