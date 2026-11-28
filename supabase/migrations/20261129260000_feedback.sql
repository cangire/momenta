-- Uygulama içi geri bildirim: kullanıcı hata / öneri / diğer yazar (cihaz bilgisiyle). Yönetici listeden görür,
-- durumunu değiştirir ve isterse cevap yazar; cevap kullanıcıya bildirim olarak gider.

create table feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  body text not null check (char_length(body) between 5 and 2000),
  context jsonb not null default '{}' check (octet_length(context::text) <= 2000),
  status text not null default 'new' check (status in ('new', 'seen', 'done')),
  reply text check (char_length(reply) <= 1000),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index on feedback (status, created_at desc);
create index on feedback (user_id, created_at desc);
alter table feedback enable row level security;
create policy "geri bildirim gönder" on feedback for insert to authenticated with check (auth.uid() = user_id);
create policy "kendi geri bildirimini gör" on feedback for select using (auth.uid() = user_id or is_admin());
revoke update, delete on feedback from authenticated, anon;

-- Kötüye kullanım sınırı: günde 10.
create or replace function feedback_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Bugünlük geri bildirim sınırına ulaştın; yarın tekrar dene';
  end if;
  new.status := 'new';
  new.reply := null;
  new.replied_at := null;
  return new;
end; $$;
create trigger feedback_before_insert before insert on feedback for each row execute function feedback_before_insert();

create or replace function admin_feedback(p_status text default null)
returns table (
  id uuid, created_at timestamptz, kind text, body text, context jsonb, status text, reply text,
  replied_at timestamptz, username text, display_name text
)
language sql stable security definer set search_path = public as $$
  select f.id, f.created_at, f.kind, f.body, f.context, f.status, f.reply, f.replied_at, p.username, p.display_name
  from feedback f join profiles p on p.id = f.user_id
  where is_admin() and (p_status is null or f.status = p_status)
  order by case f.status when 'new' then 0 when 'seen' then 1 else 2 end, f.created_at desc
  limit 200;
$$;
revoke execute on function admin_feedback(text) from public, anon;
grant execute on function admin_feedback(text) to authenticated;

create or replace function admin_update_feedback(p_id uuid, p_status text, p_reply text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f feedback;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_status not in ('new', 'seen', 'done') then raise exception 'Geçersiz durum'; end if;
  select * into f from feedback where id = p_id;
  if f.id is null then raise exception 'Bulunamadı'; end if;
  update feedback set status = p_status,
    reply = coalesce(nullif(trim(coalesce(p_reply, '')), ''), reply),
    replied_at = case when nullif(trim(coalesce(p_reply, '')), '') is not null then now() else replied_at end
  where id = p_id;
  if nullif(trim(coalesce(p_reply, '')), '') is not null then
    perform notify(f.user_id, null, 'feedback', 'Geri bildirimine cevap geldi', left(trim(p_reply), 180), '/feedback');
  end if;
end; $$;
revoke execute on function admin_update_feedback(uuid, text, text) from public, anon;
grant execute on function admin_update_feedback(uuid, text, text) to authenticated;
