-- Birlikte izleme planı: grup sohbetinde etkinlik (ad, zaman, isteğe bağlı içerik ve not), katılım yanıtları,
-- kurulunca üyelere bildirim ve başlamadan ~1 saat önce katılanlara hatırlatma (10 dakikada bir kontrol).

create table group_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references chat_groups on delete cascade,
  created_by uuid default auth.uid() references profiles on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 100),
  media_id uuid references media_items on delete set null,
  starts_at timestamptz not null,
  note text check (char_length(note) <= 300),
  reminded boolean not null default false,
  created_at timestamptz not null default now()
);
create index on group_events (group_id, starts_at);
create index on group_events (starts_at) where not reminded;

create table group_event_rsvps (
  event_id uuid not null references group_events on delete cascade,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  response text not null check (response in ('yes', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table group_events enable row level security;
create policy "etkinlikleri gör" on group_events for select using (is_group_member(group_id, auth.uid()));
create policy "etkinlik planla" on group_events for insert
  with check (created_by = auth.uid() and is_group_member(group_id, auth.uid()) and starts_at > now() - interval '1 hour');
create policy "etkinliği düzenle" on group_events for update using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "etkinliği sil" on group_events for delete using (created_by = auth.uid());
revoke update on group_events from authenticated, anon;
grant update (title, starts_at, note, media_id) on group_events to authenticated;

create or replace function event_group(p_event uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from group_events where id = p_event;
$$;

alter table group_event_rsvps enable row level security;
create policy "yanıtları gör" on group_event_rsvps for select using (is_group_member(event_group(event_id), auth.uid()));
create policy "yanıt ver" on group_event_rsvps for insert
  with check (user_id = auth.uid() and is_group_member(event_group(event_id), auth.uid()));
create policy "yanıtı değiştir" on group_event_rsvps for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "yanıtı geri al" on group_event_rsvps for delete using (user_id = auth.uid());

-- Kurulunca: kuran "katılıyorum" sayılır, diğer üyelere bildirim.
create or replace function on_group_event_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare g chat_groups; m record;
begin
  select * into g from chat_groups where id = new.group_id;
  insert into group_event_rsvps (event_id, user_id, response) values (new.id, new.created_by, 'yes')
    on conflict do nothing;
  for m in select user_id from chat_group_members where group_id = new.group_id and user_id <> new.created_by loop
    perform notify(m.user_id, new.created_by, 'group',
      display_name_of(new.created_by) || ' bir izleme planladı',
      new.title || ' — ' || to_char(new.starts_at at time zone 'Europe/Istanbul', 'DD.MM HH24:MI') || ' (' || g.name || ')',
      '/group/' || new.group_id);
  end loop;
  return new;
end; $$;
create trigger group_events_created after insert on group_events
  for each row execute function on_group_event_created();

-- Hatırlatma: 60 dakika içinde başlayacak etkinlikler için "katılıyorum / belki" diyenlere.
create or replace function send_event_reminders() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare e record; r record; n int := 0;
begin
  for e in select * from group_events where not reminded and starts_at between now() and now() + interval '60 minutes' loop
    for r in select user_id from group_event_rsvps where event_id = e.id and response in ('yes', 'maybe') loop
      insert into notifications (user_id, actor_id, kind, title, body, url)
      values (r.user_id, null, 'group', 'Birazdan: ' || e.title,
              to_char(e.starts_at at time zone 'Europe/Istanbul', 'HH24:MI') || '''de başlıyor', '/group/' || e.group_id);
      n := n + 1;
    end loop;
    update group_events set reminded = true where id = e.id;
  end loop;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end if;
  return n;
end; $$;
revoke all on function send_event_reminders() from public, anon, authenticated;
select cron.schedule('event-reminders', '*/10 * * * *', $$ select send_event_reminders(); $$);

-- Grubun yaklaşan (ve 3 saat öncesine kadar başlamış) etkinlikleri, yanıt sayıları ve benim yanıtım.
create or replace function group_upcoming_events(p_group uuid)
returns table (
  id uuid, title text, starts_at timestamptz, note text, created_by uuid,
  media_id uuid, media_title text, poster_url text,
  yes_count int, maybe_count int, no_count int, my_response text
)
language sql stable security invoker set search_path = public as $$
  select e.id, e.title, e.starts_at, e.note, e.created_by, m.id, m.title, m.poster_url,
         (select count(*)::int from group_event_rsvps r where r.event_id = e.id and r.response = 'yes'),
         (select count(*)::int from group_event_rsvps r where r.event_id = e.id and r.response = 'maybe'),
         (select count(*)::int from group_event_rsvps r where r.event_id = e.id and r.response = 'no'),
         (select r.response from group_event_rsvps r where r.event_id = e.id and r.user_id = auth.uid())
  from group_events e
  left join media_items m on m.id = e.media_id
  where e.group_id = p_group and e.starts_at > now() - interval '3 hours'
  order by e.starts_at
  limit 10;
$$;
grant execute on function group_upcoming_events(uuid) to authenticated;
