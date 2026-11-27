-- Kişi takibi: sanatçı, yönetmen, oyuncu, stüdyo, yazar, akademisyen.
-- Günlük bir iş (pg_cron → person-releases fonksiyonu) takip edilen kişilerin eserlerini tarar;
-- yeni bir albüm / film / oyun / kitap görünce takipçilere bildirim yazar.

create table person_follows (
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  person_id text not null check (person_id ~ '^(tmdb|igdb|ol|oa|dz):[A-Za-z0-9]{1,20}$'),
  name text not null check (char_length(name) <= 200),
  role text check (char_length(role) <= 50),
  photo_url text check (char_length(photo_url) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_id, person_id)
);
create index on person_follows (person_id);
alter table person_follows enable row level security;
create policy "takip ettiği kişileri gör" on person_follows for select using (auth.uid() = user_id);
create policy "kişi takip et" on person_follows for insert with check (auth.uid() = user_id);
create policy "kişi takibini bırak" on person_follows for delete using (auth.uid() = user_id);

-- Her kişi için daha önce görülen eserler (katalog kimlikleri). Yalnızca sunucu (service_role) erişir.
create table person_watch (
  person_id text primary key,
  seen uuid[] not null default '{}',
  checked_at timestamptz
);
alter table person_watch enable row level security;

-- Bir kişiyi kaç kişi takip ediyor (kişi sayfasında gösterilir; tek tek takipçiler gizli kalır).
create or replace function person_follower_count(p_person text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from person_follows where person_id = p_person;
$$;
grant execute on function person_follower_count(text) to authenticated;

-- Her sabah 06:00 UTC (09:00 TR) tarama.
create extension if not exists pg_cron;
select cron.schedule(
  'person-releases',
  '0 6 * * *',
  $$
  select net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/person-releases',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
