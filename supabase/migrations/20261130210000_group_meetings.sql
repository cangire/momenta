-- Grup sesli toplantısı: "şu gün bu kitabı / filmi / makaleyi tartışalım". group_events'e tür eklenir
-- (watch = izleme planı, meeting = sesli tartışma); ikisi de üyelerin takviminde görünür.
alter table group_events add column kind text not null default 'watch' check (kind in ('watch', 'meeting'));

create or replace function on_group_event_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare g chat_groups; m record; en boolean;
begin
  select * into g from chat_groups where id = new.group_id;
  insert into group_event_rsvps (event_id, user_id, response) values (new.id, new.created_by, 'yes')
    on conflict do nothing;
  for m in select user_id from chat_group_members where group_id = new.group_id and user_id <> new.created_by loop
    en := is_en(m.user_id);
    perform notify(m.user_id, new.created_by, 'group',
      display_name_of(new.created_by) || case
        when new.kind = 'meeting' and en then ' scheduled a voice discussion'
        when new.kind = 'meeting' then ' sesli bir tartışma planladı'
        when en then ' planned a watch party'
        else ' bir izleme planladı' end,
      new.title || ' — ' || to_char(new.starts_at at time zone 'Europe/Istanbul',
        case when en then 'Mon DD HH24:MI' else 'DD.MM HH24:MI' end) || ' (' || g.name || ')',
      '/group/' || new.group_id);
  end loop;
  return new;
end; $$;

drop function if exists group_upcoming_events(uuid);
create function group_upcoming_events(p_group uuid)
returns table (id uuid, title text, starts_at timestamptz, note text, created_by uuid, media_id uuid, media_title text,
  poster_url text, media_type media_type, kind text, yes_count int, maybe_count int, no_count int, my_response text)
language sql stable set search_path = public as $$
  select e.id, e.title, e.starts_at, e.note, e.created_by, m.id, loc_title(m.title, m.metadata),
         loc_poster(m.poster_url, m.metadata), m.type, e.kind,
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

-- Takvim: üyesi olduğum grupların planları (katılmayacağım dediklerim hariç).
create or replace function my_group_events()
returns table (id uuid, group_id uuid, group_name text, title text, kind text, starts_at timestamptz,
  media_id uuid, media_title text, poster_url text, media_type media_type, my_response text)
language sql stable set search_path = public as $$
  select e.id, e.group_id, g.name, e.title, e.kind, e.starts_at, m.id, loc_title(m.title, m.metadata),
         loc_poster(m.poster_url, m.metadata), m.type, r.response
  from group_events e
  join chat_group_members me on me.group_id = e.group_id and me.user_id = auth.uid()
  join chat_groups g on g.id = e.group_id
  left join media_items m on m.id = e.media_id
  left join group_event_rsvps r on r.event_id = e.id and r.user_id = auth.uid()
  where e.starts_at between now() - interval '1 day' and now() + interval '180 days'
    and coalesce(r.response, '') <> 'no'
  order by e.starts_at
  limit 100;
$$;
revoke execute on function my_group_events() from public, anon;
grant execute on function my_group_events() to authenticated;
