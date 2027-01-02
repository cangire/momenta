-- Kişi sohbetinde anket: grup kurmadan iki kişi arasında. Kişi sohbeti önerilere bağlı olduğu için anket de bir
-- öneriye (recommendation_id) bağlanır; yalnızca o önerinin iki tarafı görür ve oy verir, araya engel girerse kapanır.

alter table polls add column recommendation_id uuid references recommendations on delete cascade;
create index on polls (recommendation_id);
alter table polls drop constraint polls_check;
alter table polls add constraint polls_place_check check (num_nonnulls(post_id, group_id, recommendation_id) = 1);

-- Mesaj ankete bağlı gider; metin sorunun kendisidir: eski sürümler ve bildirim onu gösterir.
alter table recommendation_messages add column poll_id uuid;

create or replace function can_see_poll(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from polls p
    where p.id = p_id
      and case
        when p.group_id is not null then is_group_member(p.group_id, auth.uid())
        when p.recommendation_id is not null then is_recommendation_participant(p.recommendation_id, auth.uid())
        else can_see_post(p.post_id) end
  );
$$;

drop policy "sohbetteki anketini sil" on polls;
create policy "sohbetteki anketini sil" on polls for delete to authenticated
  using (user_id = auth.uid() and post_id is null);

-- Silinen / kaldırılan anketin sorusu sohbette kalmaz. Boş mesaj olamayacağı için yerine simge yazılır.
create or replace function on_person_poll_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update recommendation_messages set body = '📊'
  where recommendation_id = old.recommendation_id and poll_id = old.id;
  return null;
end; $$;
revoke execute on function on_person_poll_deleted() from public, anon, authenticated;
create trigger polls_clear_person_message after delete on polls for each row
  when (old.recommendation_id is not null) execute function on_person_poll_deleted();

-- Yeni parametre: eskisi silinir ki iki sürümü birden durmasın.
drop function create_poll(uuid, text, uuid[], int, uuid, boolean);
create or replace function create_poll(p_user uuid, p_body text, p_media uuid[], p_hours int, p_group uuid,
  p_followers_only boolean, p_recommendation uuid default null)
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
  if p_group is not null and p_recommendation is not null then raise exception 'poll_group'; end if;
  if p_recommendation is not null then
    -- Sunucu rolüyle çağrılır; is_recommendation_participant yalnızca oturumdaki kişiye cevap verir, denetim burada.
    if not exists (
      select 1 from recommendations r
      where r.id = p_recommendation and p_user in (r.from_user, r.to_user)
        and not is_blocked_between(r.from_user, r.to_user)
    ) then raise exception 'poll_group'; end if;
  elsif p_group is not null then
    if not is_group_member(p_group, p_user) then raise exception 'poll_group'; end if;
  else
    insert into posts (user_id, body, followers_only) values (p_user, p_body, coalesce(p_followers_only, false))
    returning id into post;
  end if;
  insert into polls (user_id, post_id, group_id, recommendation_id, body, media_ids, closes_at)
  values (p_user, post, p_group, p_recommendation, p_body, p_media, now() + make_interval(hours => p_hours))
  returning id into poll;
  if p_group is not null then
    insert into chat_group_messages (group_id, sender_id, body, post_type, post_id)
    values (p_group, p_user, p_body, 'poll', poll);
  elsif p_recommendation is not null then
    insert into recommendation_messages (recommendation_id, sender_id, body, poll_id)
    values (p_recommendation, p_user, p_body, poll);
  end if;
  return jsonb_build_object('id', poll, 'postId', post);
end; $$;
revoke execute on function create_poll(uuid, text, uuid[], int, uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function create_poll(uuid, text, uuid[], int, uuid, boolean, uuid) to service_role;

-- Adlar iki tür sohbette de görünür, akışta görünmez (gerisi aynı).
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
        'voters', case when s.post_id is null and (s.closed or s.mine is not null or s.user_id = auth.uid())
          then (select coalesce(jsonb_agg(coalesce(pr.display_name, pr.username) order by v.created_at), '[]'::jsonb)
                from poll_votes v join profiles pr on pr.id = v.user_id
                where v.poll_id = s.id and v.media_id = m.id and not is_blocked_between(auth.uid(), v.user_id))
          else '[]'::jsonb end
      ) order by o.n), '[]'::jsonb)
      from unnest(s.media_ids) with ordinality as o(media_id, n) join media_items m on m.id = o.media_id)
  )
  from seen s;
$$;
