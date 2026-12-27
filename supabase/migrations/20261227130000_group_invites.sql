-- Gruba bağlantıyla davet: her grubun tek geçerli bağlantısı olur, 30 gün geçerlidir (üye yeniden paylaşınca uzar).
-- Bağlantıya dokunan yalnızca grubun adını ve üye sayısını görür; katılınca üye olur. Kurucu bağlantıyı yenileyebilir;
-- biri gruptan çıkarılınca bağlantı silinir (eski bağlantıyla geri giremesin).

create table group_invites (
  group_id uuid primary key references chat_groups on delete cascade,
  code text not null unique,
  created_by uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index on group_invites (created_by);
-- Politika yok: kod yalnızca aşağıdaki fonksiyonlarla okunur.
alter table group_invites enable row level security;
revoke all on group_invites from anon, authenticated;

create or replace function group_invite_code(p_group uuid, p_reset boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  my_role text;
  -- 64 rastgele bit (uuid'nin sabit sürüm haneleri dışındaki kısmı).
  raw text := replace(gen_random_uuid()::text, '-', '');
  fresh text := left(raw, 12) || right(raw, 4);
  c text;
begin
  select role into my_role from chat_group_members where group_id = p_group and user_id = me;
  if my_role is null then raise exception 'not_member'; end if;
  if p_reset then
    if my_role = 'member' then raise exception 'not_group_owner'; end if;
    delete from group_invites where group_id = p_group;
  end if;
  insert into group_invites as i (group_id, code, created_by) values (p_group, fresh, me)
  on conflict (group_id) do update set
    code = case when i.expires_at > now() then i.code else excluded.code end,
    created_by = case when i.expires_at > now() then i.created_by else excluded.created_by end,
    expires_at = excluded.expires_at
  returning code into c;
  return c;
end; $$;
revoke execute on function group_invite_code(uuid, boolean) from public, anon;
grant execute on function group_invite_code(uuid, boolean) to authenticated;

create or replace function join_chat_group(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  i group_invites;
  g chat_groups;
  msg text;
begin
  if me is null then raise exception 'Giriş gerekli'; end if;
  select * into i from group_invites where code = p_code and expires_at > now();
  if i.group_id is null then raise exception 'invite_invalid'; end if;
  -- Aynı anda katılanlar 50 kişi sınırını aşamasın.
  select * into g from chat_groups where id = i.group_id for update;
  if exists (select 1 from chat_group_members where group_id = g.id and user_id = me) then return g.id; end if;
  -- Davet eden ya da kurucuyla arada engel varsa bağlantı geçersiz görünür (engel belli edilmez).
  if is_blocked_between(me, i.created_by) or exists (
    select 1 from chat_group_members m
    where m.group_id = g.id and m.role = 'owner' and is_blocked_between(me, m.user_id)) then
    raise exception 'invite_invalid';
  end if;
  if (select count(*) from chat_group_members where group_id = g.id) >= 50 then raise exception 'group_full'; end if;
  if (select count(*) from chat_group_members where user_id = me and joined_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many';
  end if;
  insert into chat_group_members (group_id, user_id) values (g.id, me);
  update chat_groups set updated_at = now() where id = g.id;
  -- Daveti paylaşana bir kez haber ver (çıkıp yeniden giren aynı bildirimi tekrarlatmasın).
  if exists (select 1 from chat_group_members where group_id = g.id and user_id = i.created_by) then
    msg := display_name_of(me) || case when is_en(i.created_by) then ' joined with your invite' else ' davetinle gruba katıldı' end;
    if not exists (select 1 from notifications n where n.user_id = i.created_by and n.actor_id = me
                   and n.url = '/group/' || g.id and n.title = msg) then
      perform notify(i.created_by, me, 'group', msg, g.name, '/group/' || g.id);
    end if;
  end if;
  return g.id;
end; $$;
revoke execute on function join_chat_group(text) from public, anon;
grant execute on function join_chat_group(text) to authenticated;

create or replace function drop_group_invite_on_kick() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() <> old.user_id then
    delete from group_invites where group_id = old.group_id;
  end if;
  return null;
end; $$;
revoke all on function drop_group_invite_on_kick() from public, anon, authenticated;
create trigger chat_group_members_kick_invite after delete on chat_group_members
  for each row execute function drop_group_invite_on_kick();

-- Paylaşım sayfasının önizlemesi: davet bağlantısı türü eklendi (kalanı 20261213050000 ile aynı).
create or replace function share_preview(p_kind text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if p_kind = 'user' then
    select jsonb_build_object(
      'kind', 'user', 'username', p.username, 'name', coalesce(p.display_name, p.username),
      'avatarUrl', p.avatar_url,
      'followers', (select count(*) from follows f where f.following_id = p.id),
      'private', p.is_private and not can_see_user(p.id),
      'library', case when can_see_user(p.id) then (select count(*) from user_library l where l.user_id = p.id) end,
      'covers', case when not can_see_user(p.id) then '[]'::jsonb else coalesce((select jsonb_agg(x.poster_url) from (
        select m.poster_url from user_library l join media_items m on m.id = l.media_id
        where l.user_id = p.id and m.poster_url is not null and coalesce(l.rating, 0) >= 8
        order by l.updated_at desc limit 6) x), '[]'::jsonb) end
    ) into r from profiles p where lower(p.username) = lower(p_id) and share_user_ok(p.id);
  elsif p_kind = 'list' then
    select jsonb_build_object(
      'kind', 'list', 'title', li.title, 'description', li.description, 'coverUrl', li.cover_url,
      'owner', coalesce(p.display_name, p.username), 'username', p.username,
      'count', (select count(*) from list_items i where i.list_id = li.id),
      'items', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'posterUrl', x.poster_url, 'type', x.type))
        from (select m.title, m.poster_url, m.type from list_items i join media_items m on m.id = i.media_id
              where i.list_id = li.id order by i.position limit 12) x), '[]'::jsonb)
    ) into r from lists li join profiles p on p.id = li.user_id
    where li.id::text = p_id and li.is_public
      and share_user_ok(li.user_id) and can_see_user(li.user_id);
  elsif p_kind = 'creation' then
    select jsonb_build_object(
      'kind', 'creation', 'title', c.title, 'creationKind', c.kind, 'description', left(c.description, 500),
      'coverUrl', c.cover_url, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'likes', (select count(*) from creation_likes k where k.creation_id = c.id)
    ) into r from creations c join profiles p on p.id = c.user_id
    where c.id::text = p_id and share_user_ok(c.user_id) and can_see_user(c.user_id);
  elsif p_kind = 'meme' then
    select jsonb_build_object(
      'kind', 'meme', 'imageUrl', x.image_url, 'aspect', x.aspect, 'topText', x.top_text,
      'bottomText', x.bottom_text, 'isClip', (x.clip_youtube_id is not null or x.video_url is not null),
      'hasSpoiler', x.has_spoiler, 'author', coalesce(p.display_name, p.username), 'username', p.username,
      'mediaTitle', m.title
    ) into r from memes x join profiles p on p.id = x.user_id left join media_items m on m.id = x.media_id
    where x.id::text = p_id and share_user_ok(x.user_id) and can_see_user(x.user_id);
  elsif p_kind = 'group' then
    -- Davet bağlantısı: yalnızca grubun adı ve üye sayısı; üyeler ve mesajlar görünmez.
    select jsonb_build_object(
      'kind', 'group', 'name', g.name,
      'count', (select count(*) from chat_group_members m where m.group_id = g.id)
    ) into r from group_invites i join chat_groups g on g.id = i.group_id
    where i.code = p_id and i.expires_at > now();
  end if;
  return r;
end; $$;
revoke execute on function share_preview(text, text) from public;
grant execute on function share_preview(text, text) to anon, authenticated;
