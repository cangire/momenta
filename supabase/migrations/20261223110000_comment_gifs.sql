-- Yorumlara GIF / çıkartma (KLIPY) ya da anlık / kesit eklenebilir; yazı isteğe bağlı olur.
-- GIF: Klipy'nin adresinden gösterilir, kopyalanmaz (sohbetteki gibi alanlar sunucuda yeniden yazılır).
-- Anlık: yalnızca bağı saklanır; silinen, kaldırılan ya da bakanın göremediği paylaşım yorumda da görünmez.

alter table comments add column if not exists gif jsonb;
alter table comments add column if not exists meme_id uuid references memes(id) on delete set null;
create index if not exists comments_meme on comments (meme_id) where meme_id is not null;
alter table comments drop constraint if exists comments_body_check;
alter table comments add constraint comments_body_check
  check (char_length(body) <= 2000 and (char_length(body) >= 1 or gif is not null or meme_id is not null));

create or replace function comments_attachment() returns trigger
language plpgsql security definer set search_path = public as $$
declare m memes;
begin
  if new.gif is not null then
    new.meme_id := null; -- tek ek
    if jsonb_typeof(new.gif) <> 'object'
       or coalesce(new.gif->>'url', '') !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9/_.-]+$'
       or coalesce(new.gif->>'kind', '') not in ('gif', 'sticker') then
      raise exception 'Bu GIF kullanılamaz';
    end if;
    new.gif := jsonb_build_object(
      'kind', new.gif->>'kind',
      'slug', left(coalesce(new.gif->>'slug', ''), 120),
      'url', new.gif->>'url',
      'width', case when coalesce(new.gif->>'width', '') ~ '^[0-9]{1,4}$' then (new.gif->>'width')::int else 1 end,
      'height', case when coalesce(new.gif->>'height', '') ~ '^[0-9]{1,4}$' then (new.gif->>'height')::int else 1 end);
  end if;
  if new.meme_id is not null then
    -- Yorumu yazan, eklediği paylaşımı görebiliyor olmalı (engel, gizli hesap).
    select * into m from memes where id = new.meme_id;
    if m.id is null or is_blocked_between(new.user_id, m.user_id)
       or (m.user_id <> new.user_id
           and coalesce((select is_private from profiles where id = m.user_id), false)
           and not exists (select 1 from follows f where f.follower_id = new.user_id and f.following_id = m.user_id)) then
      raise exception 'Bu paylaşım kullanılamaz';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists comments_attachment on comments;
create trigger comments_attachment before insert on comments for each row execute function comments_attachment();
revoke all on function comments_attachment() from public, anon, authenticated;

-- Anlık silinince: yazısı olan yorum kalır (bağ boşalır), yalnızca o anlıktan oluşan yorum silinir.
create or replace function memes_delete_bare_comments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from comments where meme_id = old.id and body = '';
  return old;
end; $$;
drop trigger if exists memes_delete_bare_comments on memes;
create trigger memes_delete_bare_comments before delete on memes for each row execute function memes_delete_bare_comments();
revoke all on function memes_delete_bare_comments() from public, anon, authenticated;

-- Bildirimde yorumun metni; yazı yoksa ekin türü.
create or replace function comment_text(c comments, p_en boolean) returns text
language sql immutable set search_path = public as $$
  select case when c.body <> '' then c.body
    when c.gif->>'kind' = 'sticker' then case when p_en then '🩷 Sticker' else '🩷 Çıkartma' end
    when c.gif is not null then '🎞️ GIF'
    else case when p_en then '🎞️ Moment' else '🎞️ Anlık' end end;
$$;
revoke all on function comment_text(comments, boolean) from public, anon, authenticated;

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
      left(comment_text(c, is_en(c.user_id)), 120), comment_link(c.target_type, c.target_id));
  end if;
end; $$;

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
        comment_text(new, is_en(parent_author)), link);
    end if;
  end if;
  if owner is null or owner = new.user_id or owner = parent_author then return new; end if;
  perform notify(owner, new.user_id, 'comment',
    display_name_of(new.user_id) || case
      when en then case when new.is_critique then ' wrote a critique' else ' commented' end
      else case when new.is_critique then ' bir eleştiri yazdı' else ' yorum yaptı' end end,
    coalesce(title, '') || ': ' || comment_text(new, en), link);
  return new;
end; $function$;

drop function comment_list(text, uuid);
create function comment_list(p_type text, p_target uuid)
returns table (
  id uuid, created_at timestamptz, body text, is_critique boolean,
  user_id uuid, username text, display_name text, avatar_url text,
  parent_id uuid, like_count int, liked_by_me boolean,
  gif jsonb, meme_id uuid, meme jsonb
)
language sql stable security invoker set search_path = public as $$
  select c.id, c.created_at, c.body, c.is_critique, p.id, p.username, p.display_name, p.avatar_url,
         c.parent_id,
         (select count(*)::int from comment_likes k where k.comment_id = c.id),
         exists (select 1 from comment_likes k where k.comment_id = c.id and k.user_id = auth.uid()),
         c.gif, c.meme_id,
         case when m.id is not null then jsonb_build_object('id', m.id, 'imageUrl', m.image_url, 'aspect', m.aspect,
           'topText', m.top_text, 'bottomText', m.bottom_text, 'hasSpoiler', m.has_spoiler) end
  from comments c join profiles p on p.id = c.user_id
  left join memes m on m.id = c.meme_id
  where c.target_type = p_type and c.target_id = p_target and not is_blocked_between(auth.uid(), c.user_id)
  order by c.created_at
  limit 500;
$$;
revoke all on function comment_list(text, uuid) from public, anon;
grant execute on function comment_list(text, uuid) to authenticated;

-- Akış önizlemesi: ekin yalnızca türü döner (kart uzamasın).
drop function comment_previews(jsonb);
create function comment_previews(p_items jsonb)
returns table (
  k text, total int, guarded boolean, id uuid, body text, created_at timestamptz,
  user_id uuid, username text, display_name text, avatar_url text,
  attachment text
)
language sql stable security definer set search_path = public as $$
  with req as (
    select e->>'k' as k, e->>'t' as t, nullif(e->>'id', '')::uuid as id,
           nullif(e->>'u', '')::uuid as u, nullif(e->>'m', '')::uuid as m
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    limit 100
  ),
  tg as (
    select r.k, r.t, x.id,
           case r.t when 'library' then (select l.media_id from user_library l where l.id = x.id)
                    when 'post' then (select g.media_id from posts g where g.id = x.id) end as media_id
    from req r cross join lateral post_target(r.t, r.id, r.u, r.m) x
    where r.t in ('library', 'meme', 'creation', 'post')
      -- Gizli hesabın ya da kilitli gönderinin yorumları yalnızca görebilene.
      and can_see_user(x.owner)
      and (r.t <> 'post' or can_see_post(x.id))
  ),
  visible as (
    select tg.k, tg.t, tg.media_id, c.*
    from tg join comments c on c.target_type = tg.t and c.target_id = tg.id
    where not is_blocked_between(auth.uid(), c.user_id)
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = c.user_id)
  ),
  -- Önizlemede yalnızca ana yorumlar (cevaplar bağlamından kopuk görünür); toplam sayı cevaplar dahil.
  ranked as (
    select v.*,
           case when v.parent_id is null
                then row_number() over (partition by v.k, v.parent_id is null order by v.created_at desc) end as nth,
           count(*) over (partition by v.k)::int as total
    from visible v
  )
  select r.k, r.total,
         r.media_id is not null and not exists (
           select 1 from user_library v where v.user_id = auth.uid() and v.media_id = r.media_id and v.status = 'completed'),
         r.id, r.body, r.created_at, p.id, p.username, p.display_name, p.avatar_url,
         case when r.gif is not null then r.gif->>'kind' when r.meme_id is not null then 'meme' end
  from ranked r join profiles p on p.id = r.user_id
  where r.nth <= 2
  order by r.k, r.created_at;
$$;
revoke all on function comment_previews(jsonb) from public, anon;
grant execute on function comment_previews(jsonb) to authenticated;

-- Şikâyet listesi: yoruma eklenen GIF / anlık da görünür.
create or replace function public.admin_reports()
 returns table(id uuid, created_at timestamp with time zone, reason text, target_type text, target_id uuid, reporter text, target_user text, target_username text, review_body text, review_media uuid, report_count integer, meme_image text, meme_text text, ai_status text, ai_reason text)
 language sql
 stable
 set search_path to 'public'
as $function$
  select r.id, r.created_at, r.reason, r.target_type, r.target_id,
         coalesce(rp.display_name, rp.username),
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username, mu.display_name, mu.username,
                  cu.display_name, cu.username, ou.display_name, ou.username, gu.display_name, gu.username, pu.display_name, pu.username),
         coalesce(tu.username, ru.username, mu.username, cu.username, ou.username, gu.username, pu.username),
         coalesce(rv.body, nullif(co.body, ''), cr.title || ' — ' || left(cr.description, 300), gp.body, pl.body),
         coalesce(rv.media_id, mm.media_id, gp.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url, co.gif->>'url', cm.image_url),
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text, cm.top_text, cm.bottom_text), ''),
         r.ai_status, r.ai_reason
  from reports r
  join profiles rp on rp.id = r.reporter_id
  left join profiles tu on r.target_type = 'user' and tu.id = r.target_id
  left join reviews rv on r.target_type = 'review' and rv.id = r.target_id
  left join profiles ru on ru.id = rv.user_id
  left join memes mm on r.target_type = 'meme' and mm.id = r.target_id
  left join profiles mu on mu.id = mm.user_id
  left join creations cr on r.target_type = 'creation' and cr.id = r.target_id
  left join profiles cu on cu.id = cr.user_id
  left join comments co on r.target_type = 'comment' and co.id = r.target_id
  left join memes cm on cm.id = co.meme_id
  left join profiles ou on ou.id = co.user_id
  left join posts gp on r.target_type = 'post' and gp.id = r.target_id
  left join profiles gu on gu.id = gp.user_id
  left join polls pl on r.target_type = 'poll' and pl.id = r.target_id
  left join profiles pu on pu.id = pl.user_id
  where is_admin() and r.resolved_at is null
  order by case r.ai_status when 'unsure' then 0 when 'error' then 1 when 'pending' then 2 else 3 end, r.created_at desc
  limit 200;
$function$;
