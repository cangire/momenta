-- Asistan cevap önbelleği: aynı kullanıcı aynı gün aynı soruyu sorarsa model yeniden çağrılmaz.
create table assistant_cache (
  user_id uuid not null references profiles on delete cascade,
  day date not null default (now() at time zone 'Europe/Istanbul')::date,
  question_key text not null,
  answer jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day, question_key)
);
alter table assistant_cache enable row level security;
-- Yalnızca sunucu erişir. Eski günler pg_cron ile temizlenir.
select cron.schedule('assistant-cache-cleanup', '30 3 * * *',
  $$ delete from assistant_cache where day < (now() at time zone 'Europe/Istanbul')::date - 1; $$);
