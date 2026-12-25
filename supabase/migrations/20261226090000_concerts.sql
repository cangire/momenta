-- "Konsere gidiyorum": sanatçı, tarih ve (isteğe bağlı) yer. Kullanıcı kendisi yazar, kendi takviminde görünür.
-- Nerede olacağını gösterdiği için yalnızca sahibine açık: profilde, akışta ya da takipçilerde görünmez.
create table concerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  -- Sanatçı sayfasından eklendiyse sayfanın kimliği; takvimden elle yazıldıysa boş.
  person_id text check (char_length(person_id) between 1 and 40),
  artist text not null check (char_length(btrim(artist)) between 1 and 200),
  photo_url text check (char_length(photo_url) <= 500),
  day date not null check (day between '1950-01-01' and '2100-01-01'),
  venue text check (char_length(venue) between 1 and 120),
  created_at timestamptz not null default now()
);
create index on concerts (user_id, day);

alter table concerts enable row level security;
create policy "konserlerim" on concerts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on concerts from anon, authenticated;
grant select, insert, update, delete on concerts to authenticated;
create trigger write_rate_limit before insert on concerts for each row execute function write_rate_limit('60', '3600');
create trigger block_under13 before insert on concerts for each row execute function block_under13();
