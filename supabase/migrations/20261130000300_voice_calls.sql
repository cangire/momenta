-- Sesli arama geçmişi: oda boşken biri girince arama başlar; başka biri girince cevaplanmış sayılır; son kişi çıkınca
-- biter (süre). Cevaplanmadan biten birebir aramada karşı tarafa "cevapsız arama" bildirimi gider. Yazma yalnızca
-- voice fonksiyonundan (service role); okuma aramanın tarafları ve grup üyeleri.
create table voice_calls (
  id uuid primary key default gen_random_uuid(),
  room text not null check (char_length(room) <= 120),
  kind text not null check (kind in ('dm', 'group')),
  group_id uuid references chat_groups on delete cascade,
  caller_id uuid not null references profiles on delete cascade,
  callee_id uuid references profiles on delete cascade,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz
);
create index on voice_calls (room, started_at desc);
create index on voice_calls (caller_id, started_at desc);
create index on voice_calls (callee_id, started_at desc);
alter table voice_calls enable row level security;
create policy "kendi aramalarını gör" on voice_calls for select using (
  auth.uid() in (caller_id, callee_id)
  or (group_id is not null and exists (
    select 1 from chat_group_members m where m.group_id = voice_calls.group_id and m.user_id = auth.uid()
  ))
);
revoke insert, update, delete on voice_calls from authenticated, anon;
