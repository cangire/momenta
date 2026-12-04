-- Yorumlara tek seviyeli cevap ve yorum beğenisi: "beğendim" diyene "teşekkürler" diyebilmek ya da yorumu beğenmek.
-- Cevaplara cevap verilmez (tek seviye); cevaplar ana yorumun altında sıralanır. Ana yorum silinince cevapları da
-- silinir.
alter table comments add column if not exists parent_id uuid references comments(id) on delete cascade;
create index if not exists comments_parent on comments (parent_id) where parent_id is not null;

create or replace function comments_check_parent() returns trigger
language plpgsql set search_path = public as $$
declare p comments;
begin
  if new.parent_id is null then return new; end if;
  select * into p from comments where id = new.parent_id;
  if p.id is null or p.parent_id is not null or p.target_type <> new.target_type or p.target_id <> new.target_id then
    raise exception 'Bu yoruma cevap verilemez';
  end if;
  new.is_critique := false;
  return new;
end; $$;
drop trigger if exists comments_check_parent on comments;
create trigger comments_check_parent before insert on comments for each row execute function comments_check_parent();

create table if not exists comment_likes (
  comment_id uuid not null references comments(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
alter table comment_likes enable row level security;
create policy "yorum beğenileri görünür" on comment_likes for select using (not is_blocked_between(auth.uid(), user_id));

-- Yorumun bağlantısı (bildirimler için): yorumun yapıldığı sayfa.
create or replace function comment_link(p_type text, p_target uuid) returns text
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'creation' then '/creation/' || p_target
    when 'meme' then '/meme/' || p_target
    when 'post' then '/post/' || p_target
    when 'library' then (select '/activity?user=' || l.user_id || '&media=' || l.media_id from user_library l where l.id = p_target)
  end;
$$;
revoke all on function comment_link(text, uuid) from public, anon, authenticated;

create or replace function set_comment_like(p_comment uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c comments; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into c from comments where id = p_comment;
  if c.id is null then raise exception 'Bulunamadı'; end if;
  if not p_on then
    delete from comment_likes where comment_id = c.id and user_id = me;
    return;
  end if;
  if is_blocked_between(me, c.user_id) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  insert into comment_likes (comment_id, user_id) values (c.id, me) on conflict do nothing;
  if found then
    perform notify(c.user_id, me, 'like',
      display_name_of(me) || case when is_en(c.user_id) then ' liked your comment' else ' yorumunu beğendi' end,
      left(c.body, 120), comment_link(c.target_type, c.target_id));
  end if;
end; $$;
revoke all on function set_comment_like(uuid, boolean) from public, anon;
grant execute on function set_comment_like(uuid, boolean) to authenticated;

-- Yorum listesi: ana yorum, beğeni sayısı, beğendin mi. Engellenenler gösterilmez.
drop function if exists comment_list(text, uuid);
create function comment_list(p_type text, p_target uuid)
returns table (
  id uuid, created_at timestamptz, body text, is_critique boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  parent_id uuid, like_count int, liked_by_me boolean
)
language sql stable security invoker set search_path = public as $$
  select c.id, c.created_at, c.body, c.is_critique, p.id, p.username, p.display_name, p.avatar_url,
         c.parent_id,
         (select count(*)::int from comment_likes k where k.comment_id = c.id),
         exists (select 1 from comment_likes k where k.comment_id = c.id and k.user_id = auth.uid())
  from comments c join profiles p on p.id = c.user_id
  where c.target_type = p_type and c.target_id = p_target and not is_blocked_between(auth.uid(), c.user_id)
  order by c.created_at
  limit 500;
$$;
revoke all on function comment_list(text, uuid) from public, anon;
grant execute on function comment_list(text, uuid) to authenticated;

-- Bildirim: gönderinin sahibine (cevap da olsa) ve cevapsa ana yorumun yazarına "yorumuna cevap verdi".
create or replace function public.on_comment_notify()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare owner uuid; title text; link text; is_clip boolean; en boolean; lm uuid; parent_author uuid;
begin
  if new.target_type = 'creation' then
    select user_id, creations.title into owner, title from creations where id = new.target_id;
    link := '/creation/' || new.target_id;
    en := is_en(owner);
  elsif new.target_type = 'library' then
    select l.user_id, l.media_id into owner, lm from user_library l where l.id = new.target_id;
    select loc_title(m.title, m.metadata) into title from media_items m where m.id = lm;
    link := '/activity?user=' || owner || '&media=' || lm;
    en := is_en(owner);
  elsif new.target_type = 'post' then
    select x.user_id into owner from posts x where x.id = new.target_id;
    en := is_en(owner);
    title := case when en then 'Your post' else 'Gönderin' end;
    link := '/post/' || new.target_id;
  else
    select user_id, clip_youtube_id is not null or video_url is not null
      into owner, is_clip from memes where id = new.target_id;
    en := is_en(owner);
    title := case when en then case when is_clip then 'Your clip' else 'Your moment' end
                  else case when is_clip then 'Kesitin' else 'Anlığın' end end;
    link := '/meme/' || new.target_id;
  end if;
  if new.parent_id is not null then
    select user_id into parent_author from comments where id = new.parent_id;
    if parent_author is not null and parent_author <> new.user_id then
      perform notify(parent_author, new.user_id, 'comment',
        display_name_of(new.user_id) || case when is_en(parent_author) then ' replied to your comment'
                                             else ' yorumuna cevap verdi' end,
        new.body, link);
    end if;
  end if;
  if owner is null or owner = new.user_id or owner = parent_author then return new; end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case
      when en then case when new.is_critique then ' wrote a critique' else ' commented' end
      else case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end end,
    coalesce(title, '') || ': ' || new.body, link);
  return new;
end; $function$;
