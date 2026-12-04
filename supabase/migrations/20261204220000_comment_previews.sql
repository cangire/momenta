-- Akış kartlarının altında son yorumlar (tıklamadan görünsün): her gönderi için son 2 yorum ve toplam sayı, tek
-- istekte. Engellenenlerin ve sessize alınanların yorumları gösterilmez. `guarded`: gönderi bir içeriğe bağlı
-- (kütüphane hareketi ya da gönderi) ve bakan o içeriği bitirmedi; başkalarının yorumları istemcide kapalı gösterilir.
create or replace function comment_previews(p_items jsonb)
returns table (
  k text, total int, guarded boolean, id uuid, body text, created_at timestamptz,
  user_id uuid, username text, display_name text, avatar_url text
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
  ),
  visible as (
    select tg.k, tg.t, tg.media_id, c.*
    from tg join comments c on c.target_type = tg.t and c.target_id = tg.id
    where not is_blocked_between(auth.uid(), c.user_id)
      and not exists (select 1 from mutes mu where mu.muter_id = auth.uid() and mu.muted_id = c.user_id)
  ),
  ranked as (
    select v.*, row_number() over (partition by v.k order by v.created_at desc) as nth,
           count(*) over (partition by v.k)::int as total
    from visible v
  )
  select r.k, r.total,
         r.media_id is not null and not exists (
           select 1 from user_library v where v.user_id = auth.uid() and v.media_id = r.media_id and v.status = 'completed'),
         r.id, r.body, r.created_at, p.id, p.username, p.display_name, p.avatar_url
  from ranked r join profiles p on p.id = r.user_id
  where r.nth <= 2
  order by r.k, r.created_at;
$$;
revoke all on function comment_previews(jsonb) from public, anon;
grant execute on function comment_previews(jsonb) to authenticated;

-- Düzeltme: yeniden gönderi bildirimi boş metinle yazılıyordu; notifications.body boş olamadığı için yeniden gönderi
-- hiç kaydedilmiyordu (sayı 1 olup geri düşüyordu). Beğeni bildirimlerinde de metin boş kalmasın.
create or replace function set_repost(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if not p_on then
    delete from reposts where user_id = me and target_type = p_type and target_id = tg.id;
    return;
  end if;
  if tg.owner = me then raise exception 'Kendi gönderini yeniden gönderemezsin'; end if;
  if is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if (select count(*) from reposts where user_id = me and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Çok hızlı; biraz sonra tekrar dene';
  end if;
  insert into reposts (user_id, target_type, target_id) values (me, p_type, tg.id) on conflict do nothing;
  if found then
    perform notify(tg.owner, me, 'repost',
      display_name_of(me) || case when is_en(tg.owner) then ' reposted your post' else ' gönderini yeniden gönderdi' end,
      -- Bildirim metni boş olamaz (notifications.body not null): gönderinin kısa özeti.
      coalesce(case p_type
        when 'post' then (select left(g.body, 120) from posts g where g.id = tg.id)
        when 'creation' then (select c.title from creations c where c.id = tg.id)
        when 'list' then (select li.title from lists li where li.id = tg.id)
        when 'meme' then (select coalesce(m.top_text, m.bottom_text) from memes m where m.id = tg.id)
        when 'library' then (select loc_title(mi.title, mi.metadata) from user_library l join media_items mi on mi.id = l.media_id where l.id = tg.id)
        when 'review' then (select left(r.body, 120) from reviews r where r.id = tg.id)
      end, ''),
      case p_type
        when 'meme' then '/meme/' || tg.id
        when 'creation' then '/creation/' || tg.id
        when 'list' then '/list/' || tg.id
        when 'post' then '/post/' || tg.id
        else '/activity?user=' || tg.owner || '&media=' || coalesce(p_media,
          (select media_id from user_library where id = tg.id), (select media_id from reviews where id = tg.id))
      end);
  end if;
end; $$;

create or replace function set_post_like(p_type text, p_id uuid, p_user uuid, p_media uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare tg record; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş yap'; end if;
  select * into tg from post_target(p_type, p_id, p_user, p_media);
  if tg.id is null then raise exception 'Bulunamadı'; end if;
  if p_on and is_blocked_between(me, tg.owner) then raise exception 'Bu kişiyle etkileşimin kapalı'; end if;
  if p_type = 'library' then
    if not p_on then
      delete from library_likes where library_id = tg.id and user_id = me;
      return;
    end if;
    insert into library_likes (library_id, user_id) values (tg.id, me) on conflict do nothing;
    if found then
      perform notify(tg.owner, me, 'like',
        display_name_of(me) || case when is_en(tg.owner) then ' liked your activity' else ' hareketini beğendi' end,
        coalesce((select loc_title(m.title, m.metadata) from user_library l join media_items m on m.id = l.media_id where l.id = tg.id), ''),
        '/activity?user=' || tg.owner || '&media=' || (select media_id from user_library where id = tg.id));
    end if;
  elsif p_type = 'post' then
    if not p_on then
      delete from post_likes where post_id = tg.id and user_id = me;
      return;
    end if;
    insert into post_likes (post_id, user_id) values (tg.id, me) on conflict do nothing;
    if found then
      perform notify(tg.owner, me, 'like',
        display_name_of(me) || case when is_en(tg.owner) then ' liked your post' else ' gönderini beğendi' end,
        coalesce((select left(body, 120) from posts where id = tg.id), ''),
        '/post/' || tg.id);
    end if;
  elsif p_type = 'review' then
    if p_on then insert into review_likes (review_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from review_likes where review_id = tg.id and user_id = me; end if;
  elsif p_type = 'meme' then
    if p_on then insert into meme_likes (meme_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from meme_likes where meme_id = tg.id and user_id = me; end if;
  elsif p_type = 'creation' then
    if p_on then insert into creation_likes (creation_id, user_id) values (tg.id, me) on conflict do nothing;
    else delete from creation_likes where creation_id = tg.id and user_id = me; end if;
  else
    raise exception 'Beğenilemez';
  end if;
end; $$;
