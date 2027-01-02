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
  -- "O gün haber ver": baştan kapalı, isteyen açar. reminded_for: haber verilen gün (tarih değişirse yeniden gider).
  remind boolean not null default false,
  reminded_for date,
  created_at timestamptz not null default now()
);
create index on concerts (user_id, day);
create index on concerts (day) where remind;

alter table concerts enable row level security;
create policy "konserlerim" on concerts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on concerts from anon, authenticated;
grant select, insert, update, delete on concerts to authenticated;
create trigger write_rate_limit before insert on concerts for each row execute function write_rate_limit('60', '3600');
create trigger block_under13 before insert on concerts for each row execute function block_under13();

-- Konser günü sabahı tek bildirim, yalnızca isteyene.
create function public.send_concert_reminders() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare c record; n int := 0; en boolean;
begin
  for c in
    update concerts set reminded_for = day
    where remind and day = (now() at time zone 'Europe/Istanbul')::date and reminded_for is distinct from day
      and not private.is_account_closed(user_id)
    returning user_id, artist, venue
  loop
    en := is_en(c.user_id);
    insert into notifications (user_id, actor_id, kind, title, body, url)
    values (c.user_id, null, 'concert',
      case when en then 'Concert today: ' else 'Bugün konser var: ' end || left(c.artist, 100),
      coalesce(c.venue, case when en then 'Have fun!' else 'İyi eğlenceler!' end), '/calendar');
    n := n + 1;
  end loop;
  if n > 0 then
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := internal_headers()
    );
  end if;
  return n;
end; $$;
revoke all on function public.send_concert_reminders() from public, anon, authenticated;
-- 06.00 UTC = Türkiye'de 09.00
select cron.schedule('concert-reminders', '0 6 * * *', $$ select public.send_concert_reminders(); $$);

-- Bildirim ayarları: konser eklendi. video, suggestion ve repost listede yoktu, kapatınca kaydedilmiyordu.
create or replace function set_muted_push(p_kinds text[]) returns void
language sql security definer set search_path = public as $$
  update profiles set muted_push = coalesce((
    select array_agg(distinct k) from unnest(p_kinds) k
    where k in ('recommendation', 'message', 'group', 'voice', 'like', 'reply', 'comment', 'repost', 'follow',
                'creation', 'release', 'video', 'price', 'list', 'suggestion', 'promo', 'concert')
  ), '{}')
  where id = auth.uid();
$$;
