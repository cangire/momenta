-- Anket: "Hangisini izleyelim?" Soru ve 2-6 içerik. Ya bir akış gönderisine (post_id) ya da bir grup sohbetine
-- (group_id) bağlıdır; kim görebiliyorsa o oy verir. Oylar tabloda doğrudan okunmaz: akışta yalnızca sayılar,
-- sohbette adlar da döner (poll_cards). Oy vermeden sonuç görünmez (oyu etkilemesin); anketi açan hep görür.

create table polls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  post_id uuid unique references posts on delete cascade,
  group_id uuid references chat_groups on delete cascade,
  body text not null check (char_length(body) between 2 and 200),
  -- Seçenekler satırın içinde: moderasyonla kaldırılıp itirazla geri yüklenen anket seçenekleriyle döner.
  media_ids uuid[] not null check (cardinality(media_ids) between 2 and 6),
  closes_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (group_id is null))
);
create index on polls (group_id);
create index on polls (user_id);

create table poll_votes (
  poll_id uuid not null references polls on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  media_id uuid not null references media_items on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index on poll_votes (user_id);
create index on poll_votes (media_id);

create or replace function can_see_poll(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from polls p
    where p.id = p_id
      and case when p.group_id is not null then is_group_member(p.group_id, auth.uid()) else can_see_post(p.post_id) end
  );
$$;
revoke execute on function can_see_poll(uuid) from public, anon;
grant execute on function can_see_poll(uuid) to authenticated;

-- Yazma yalnızca fonksiyonlarla. Sohbetteki anketini sahibi silebilir (akıştaki, gönderisiyle silinir).
alter table polls enable row level security;
create policy "anketi gör" on polls for select to authenticated using (can_see_poll(id) or is_admin());
create policy "sohbetteki anketini sil" on polls for delete to authenticated
  using (user_id = auth.uid() and group_id is not null);
revoke all on polls from anon, authenticated;
grant select, delete on polls to authenticated;
-- Oylar: politika yok, istemci hiç okuyamaz.
alter table poll_votes enable row level security;
revoke all on poll_votes from anon, authenticated;
create trigger write_rate_limit before insert on poll_votes for each row execute function write_rate_limit('300', '600');
create trigger block_under13 before insert on poll_votes for each row execute function block_under13();

-- Sohbet mesajı ankete bağla gider (post_type = 'poll'); metin sorunun kendisidir: eski sürümler onu gösterir.
alter table chat_group_messages drop constraint chat_group_messages_post_check;
alter table chat_group_messages add constraint chat_group_messages_post_check
  check ((post_type is null) = (post_id is null)
    and (post_type is null or post_type in ('library', 'review', 'meme', 'creation', 'list', 'post', 'poll')));

-- Silinen / kaldırılan anketin sorusu sohbette de kalmaz (kart "silinmiş" gösterir).
create or replace function on_poll_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update chat_group_messages set body = '' where group_id = old.group_id and post_type = 'poll' and post_id = old.id;
  return null;
end; $$;
revoke execute on function on_poll_deleted() from public, anon, authenticated;
create trigger polls_clear_message after delete on polls for each row when (old.group_id is not null)
  execute function on_poll_deleted();

-- Anketi aç: yalnızca sunucu fonksiyonu çağırır (soru önce dil denetiminden geçer). Tek işlemde gönderi ya da mesaj.
create or replace function create_poll(p_user uuid, p_body text, p_media uuid[], p_hours int, p_group uuid,
  p_followers_only boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  poll uuid;
  post uuid;
begin
  -- Sunucu rolüyle çağrılır: block_under13 tetikleyicisi auth.uid() göremez, burada bakılır.
  if exists (select 1 from age_checks where user_id = p_user and band = 'under13') then
    raise exception 'under13' using errcode = '42501';
  end if;
  if p_hours is null or p_hours not in (24, 72, 168) then raise exception 'poll_hours'; end if;
  if (select count(distinct x) from unnest(p_media) x) is distinct from cardinality(p_media)
     or (select count(*) from media_items where id = any (p_media)) is distinct from cardinality(p_media)::bigint then
    raise exception 'poll_media';
  end if;
  if p_group is not null then
    if not is_group_member(p_group, p_user) then raise exception 'poll_group'; end if;
  else
    insert into posts (user_id, body, followers_only) values (p_user, p_body, coalesce(p_followers_only, false))
    returning id into post;
  end if;
  insert into polls (user_id, post_id, group_id, body, media_ids, closes_at)
  values (p_user, post, p_group, p_body, p_media, now() + make_interval(hours => p_hours))
  returning id into poll;
  if p_group is not null then
    insert into chat_group_messages (group_id, sender_id, body, post_type, post_id)
    values (p_group, p_user, p_body, 'poll', poll);
  end if;
  return jsonb_build_object('id', poll, 'postId', post);
end; $$;
revoke execute on function create_poll(uuid, text, uuid[], int, uuid, boolean) from public, anon, authenticated;
grant execute on function create_poll(uuid, text, uuid[], int, uuid, boolean) to service_role;

-- Oy ver, değiştir; p_media boşsa oyu geri al.
create or replace function vote_poll(p_poll uuid, p_media uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p polls;
begin
  if auth.uid() is null or not can_see_poll(p_poll) then raise exception 'Bu anket artık görünmüyor'; end if;
  select * into p from polls where id = p_poll for share;
  if p.closes_at <= now() then raise exception 'Anket bitti'; end if;
  if p_media is null then
    delete from poll_votes where poll_id = p_poll and user_id = auth.uid();
    return;
  end if;
  if not (p_media = any (p.media_ids)) then raise exception 'Geçersiz seçenek'; end if;
  insert into poll_votes (poll_id, user_id, media_id) values (p_poll, auth.uid(), p_media)
  on conflict (poll_id, user_id) do update set media_id = excluded.media_id, created_at = now();
end; $$;
revoke execute on function vote_poll(uuid, uuid) from public, anon;
grant execute on function vote_poll(uuid, uuid) to authenticated;

-- Süresi dolmadan bitir (yalnızca açan).
create or replace function close_poll(p_poll uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update polls set closes_at = now() where id = p_poll and user_id = auth.uid() and closes_at > now();
  if not found then raise exception 'Bu anketi bitiremezsin'; end if;
end; $$;
revoke execute on function close_poll(uuid) from public, anon;
grant execute on function close_poll(uuid) to authenticated;

-- Anket kartları (tek istekte): kimlikle (sohbet) ya da gönderi kimliğiyle (akış). Göremediğin anket dönmez.
create or replace function poll_cards(p_polls uuid[], p_posts uuid[])
returns setof jsonb
language sql stable security definer set search_path = public as $$
  with seen as (
    select p.*, v.media_id as mine, p.closes_at <= now() as closed
    from polls p
    left join poll_votes v on v.poll_id = p.id and v.user_id = auth.uid()
    where (p.id = any (p_polls[1:200]) or p.post_id = any (p_posts[1:200])) and can_see_poll(p.id)
  )
  select jsonb_build_object(
    'id', s.id, 'postId', s.post_id, 'groupId', s.group_id, 'userId', s.user_id, 'question', s.body,
    'closesAt', s.closes_at, 'closed', s.closed, 'mine', s.mine,
    'revealed', s.closed or s.mine is not null or s.user_id = auth.uid(),
    'total', (select count(*) from poll_votes v where v.poll_id = s.id),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'type', m.type, 'title', loc_title(m.title, m.metadata),
        'posterUrl', loc_poster(m.poster_url, m.metadata), 'year', m.year,
        'votes', case when s.closed or s.mine is not null or s.user_id = auth.uid()
          then (select count(*) from poll_votes v where v.poll_id = s.id and v.media_id = m.id) end,
        'voters', case when s.group_id is not null and (s.closed or s.mine is not null or s.user_id = auth.uid())
          then (select coalesce(jsonb_agg(coalesce(pr.display_name, pr.username) order by v.created_at), '[]'::jsonb)
                from poll_votes v join profiles pr on pr.id = v.user_id
                where v.poll_id = s.id and v.media_id = m.id and not is_blocked_between(auth.uid(), v.user_id))
          else '[]'::jsonb end
      ) order by o.n), '[]'::jsonb)
      from unnest(s.media_ids) with ordinality as o(media_id, n) join media_items m on m.id = o.media_id)
  )
  from seen s;
$$;
revoke execute on function poll_cards(uuid[], uuid[]) from public, anon;
grant execute on function poll_cards(uuid[], uuid[]) to authenticated;

-- Şikâyet ve moderasyon: sohbetteki anket kendi türüyle; akıştaki anket gönderisiyle şikâyet edilir.
alter table reports drop constraint if exists reports_target_type_check;
alter table reports add constraint reports_target_type_check
  check (target_type in ('user', 'review', 'reply', 'meme', 'creation', 'comment', 'post', 'poll'));

-- Kaldırılan gönderinin anketi de kopyaya girer: itiraz kabul edilirse birlikte geri yüklenir (oylar dönmez).
create or replace function moderation_log_poll() returns trigger
language plpgsql security definer set search_path = public as $$
declare snap jsonb;
begin
  select to_jsonb(p) into snap from polls p where p.post_id = new.target_id;
  if snap is not null then new.snapshot := new.snapshot || jsonb_build_object('poll', snap); end if;
  return new;
end; $$;
revoke execute on function moderation_log_poll() from public, anon, authenticated;
create trigger moderation_log_poll before insert on moderation_log for each row
  when (new.target_type = 'post' and new.action = 'removed') execute function moderation_log_poll();

create or replace function moderation_target_label(p_type text) returns text
language sql immutable set search_path = public as $$
  select case p_type
    when 'review' then 'Yorumun'
    when 'reply' then 'Cevabın'
    when 'comment' then 'Yorumun'
    when 'meme' then 'Paylaşımın'
    when 'creation' then 'Paylaşımın'
    when 'post' then 'Gönderin'
    when 'poll' then 'Anketin'
    else 'İçeriğin' end;
$$;
create or replace function moderation_target_label(p_type text, p_en boolean) returns text
language sql immutable set search_path = public as $$
  select case when not p_en then moderation_target_label(p_type)
    else case p_type
      when 'review' then 'Your review'
      when 'reply' then 'Your reply'
      when 'comment' then 'Your comment'
      when 'meme' then 'Your post'
      when 'creation' then 'Your post'
      when 'post' then 'Your post'
      when 'poll' then 'Your poll'
      else 'Your content' end end;
$$;

-- Yönetici: şikâyet listesi, kaldırma ve itiraz fonksiyonlarına anket eklendi (gerisi aynı).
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
         coalesce(rv.body, co.body, cr.title || ' — ' || left(cr.description, 300), gp.body, pl.body),
         coalesce(rv.media_id, mm.media_id, gp.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url),
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text), ''),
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
  left join profiles ou on ou.id = co.user_id
  left join posts gp on r.target_type = 'post' and gp.id = r.target_id
  left join profiles gu on gu.id = gp.user_id
  left join polls pl on r.target_type = 'poll' and pl.id = r.target_id
  left join profiles pu on pu.id = pl.user_id
  where is_admin() and r.resolved_at is null
  order by case r.ai_status when 'unsure' then 0 when 'error' then 1 when 'pending' then 2 else 3 end, r.created_at desc
  limit 200;
$function$;

CREATE OR REPLACE FUNCTION public.admin_remove_reported(p_report uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r reports;
  tbl text;
  snap jsonb;
  owner uuid;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into r from reports where id = p_report;
  if r.id is null then raise exception 'Şikâyet bulunamadı'; end if;
  tbl := case r.target_type
    when 'review' then 'reviews' when 'reply' then 'review_replies' when 'comment' then 'comments'
    when 'meme' then 'memes' when 'creation' then 'creations' when 'post' then 'posts'
    when 'poll' then 'polls' end;
  if tbl is null then raise exception 'Bu şikâyet türünde içerik kaldırılamaz'; end if;

  execute format('select to_jsonb(t) from %I t where id = $1', tbl) into snap using r.target_id;
  if snap is not null then
    owner := (snap->>'user_id')::uuid;
    insert into moderation_log (report_id, target_type, target_id, target_user, action, reason, snapshot, by_admin)
    values (r.id, r.target_type, r.target_id, owner, 'removed', r.reason, snap, true);
    execute format('delete from %I where id = $1', tbl) using r.target_id;
    if is_en(owner) then
      perform notify(owner, null, 'moderation', moderation_target_label(r.target_type, true) || ' was removed',
        'It was removed for violating the community guidelines. Reason: ' || r.reason, null);
    else
      perform notify(owner, null, 'moderation', moderation_target_label(r.target_type) || ' kaldırıldı',
        'Topluluk kurallarına aykırı bulunduğu için kaldırıldı. Neden: ' || r.reason, null);
    end if;
  end if;
  update reports set resolved_at = now(), auto_action = 'removed'
  where target_id = r.target_id and resolved_at is null;
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_decide_appeal(p_id uuid, p_accept boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  a moderation_appeals;
  l moderation_log;
  tbl text;
  note text := nullif(trim(coalesce(p_note, '')), '');
  label text;
  en boolean;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into a from moderation_appeals where id = p_id;
  if a.id is null or a.status <> 'pending' then raise exception 'Bekleyen itiraz bulunamadı'; end if;
  select * into l from moderation_log where id = a.log_id;
  en := is_en(a.user_id);
  label := moderation_target_label(l.target_type, en);

  if p_accept then
    tbl := case l.target_type when 'review' then 'reviews' when 'reply' then 'review_replies'
                              when 'comment' then 'comments' when 'meme' then 'memes'
                              when 'creation' then 'creations' when 'post' then 'posts'
                              when 'poll' then 'polls' end;
    if tbl is null then raise exception 'Bu tür geri yüklenemiyor'; end if;
    perform set_config('momenta.restoring', '1', true);
    if l.action = 'unlinked' then
      update memes set media_id = (l.snapshot->>'media_id')::uuid where id = l.target_id;
    elsif l.action = 'spoiler' then
      execute format('update %I set has_spoiler = false where id = $1', tbl) using l.target_id;
    else
      execute format('insert into %I select * from jsonb_populate_record(null::%I, $1) on conflict (id) do nothing', tbl, tbl)
        using l.snapshot;
      -- Anketli gönderi: anket gönderiyle birlikte silinmişti (kopyası moderation_log'da).
      if l.target_type = 'post' and l.snapshot ? 'poll' then
        insert into polls select * from jsonb_populate_record(null::polls, l.snapshot->'poll') on conflict (id) do nothing;
      end if;
    end if;
    perform set_config('momenta.restoring', '', true);
    update moderation_appeals set status = 'accepted', admin_note = note, decided_at = now() where id = p_id;
    if en then
      perform notify(a.user_id, null, 'moderation', 'Your appeal was accepted',
        label || ' has been restored. ' || coalesce(note, 'Sorry for the wrong decision.'), '/appeals');
    else
      perform notify(a.user_id, null, 'moderation', 'İtirazın kabul edildi',
        label || ' geri yüklendi. ' || coalesce(note, 'Hatalı karar için kusura bakma.'), '/appeals');
    end if;
  else
    update moderation_appeals set status = 'rejected', admin_note = note, decided_at = now() where id = p_id;
    if en then
      perform notify(a.user_id, null, 'moderation', 'Your appeal was reviewed',
        'The decision stands. ' || coalesce(note, 'The content was found to violate the community guidelines.'), '/appeals');
    else
      perform notify(a.user_id, null, 'moderation', 'İtirazın incelendi',
        'Karar değişmedi. ' || coalesce(note, 'İçerik topluluk kurallarına aykırı bulundu.'), '/appeals');
    end if;
  end if;
end; $function$;
