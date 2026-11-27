-- Yorum beğenileri ve tek seviyeli cevaplar.

create table review_likes (
  review_id uuid not null references reviews on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);
alter table review_likes enable row level security;
create policy "beğeniler okunabilir" on review_likes for select using (true);
create policy "beğen" on review_likes for insert with check (auth.uid() = user_id);
create policy "beğeniyi geri al" on review_likes for delete using (auth.uid() = user_id);

create table review_replies (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references reviews on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  has_spoiler boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index on review_replies (review_id, created_at);
alter table review_replies enable row level security;
create policy "cevaplar okunabilir" on review_replies for select using (true);
-- Yorumun sahibiyle aranızda engel varsa cevap yazılamaz.
create policy "cevap yaz" on review_replies for insert with check (
  auth.uid() = user_id
  and not is_blocked_between(user_id, (select r.user_id from reviews r where r.id = review_id))
);
create policy "kendi cevabını düzenle" on review_replies for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "kendi cevabını sil" on review_replies for delete using (auth.uid() = user_id);

-- Şikayet hedeflerine cevap da eklendi.
alter table reports drop constraint reports_target_type_check;
alter table reports add constraint reports_target_type_check check (target_type in ('user', 'review', 'reply'));

-- Bir içeriğin yorumları + beğeni / cevap sayıları + bu kullanıcının beğenip beğenmediği.
create or replace function review_stats(p_media_id uuid)
returns table (review_id uuid, likes bigint, replies bigint, liked_by_me boolean)
language sql
stable
security invoker
set search_path = public
as $$
  select r.id,
         (select count(*) from review_likes l where l.review_id = r.id),
         (select count(*) from review_replies c where c.review_id = r.id),
         exists (select 1 from review_likes l where l.review_id = r.id and l.user_id = auth.uid())
  from reviews r
  where r.media_id = p_media_id;
$$;
grant execute on function review_stats(uuid) to anon, authenticated;
