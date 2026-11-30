-- "Yedekten yükle": Verilerimi indir dosyasıyla (momenta-export/1) yeni / boş hesaba hızlı kurulum. Kütüphane
-- (durum, puan, ilerleme), yorumlar, listeler (içerikleriyle), takip edilen kişiler ve sanatçılar geri gelir.
-- Var olan kayıtların üstüne yazılmaz; katalogda artık olmayan içerikler ve silinmiş hesaplar atlanır.
-- Mesajlar, bildirimler, anlıklar ve eserler geri yüklenmez (dosyaları ve karşı tarafları var).
create or replace function on_library_finished_suggest() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  src media_items;
  pick record;
  en boolean;
  src_title text;
  pick_title text;
begin
  -- Yedekten geri yüklerken yüzlerce "bitti" kaydı öneri bildirimi üretmesin.
  if current_setting('momenta.restoring', true) = 'on' then return new; end if;
  if new.status <> 'completed' or (tg_op = 'UPDATE' and old.status = 'completed') then return new; end if;
  if coalesce(new.rating, 7) < 7 then return new; end if;
  if exists (select 1 from notifications where user_id = new.user_id and kind = 'suggestion'
             and created_at > now() - interval '20 hours') then return new; end if;

  select * into src from media_items where id = new.media_id;
  if src.id is null or coalesce(cardinality(src.genres), 0) = 0 then return new; end if;

  select m.id, m.title, m.metadata into pick
  from media_items m join user_library l on l.media_id = m.id
  where m.type = src.type and m.id <> src.id and m.genres && src.genres
    and not exists (select 1 from user_library x where x.user_id = new.user_id and x.media_id = m.id)
  group by m.id
  order by cardinality(array(select unnest(m.genres) intersect select unnest(src.genres))) desc,
           count(*) filter (where l.rating >= 8) desc, count(*) desc
  limit 1;
  if pick.id is null then return new; end if;

  en := is_en(new.user_id);
  src_title := case when en then coalesce(src.metadata->'en'->>'title', src.title) else src.title end;
  pick_title := case when en then coalesce(pick.metadata->'en'->>'title', pick.title) else pick.title end;
  perform notify(new.user_id, null, 'suggestion',
    case when en then 'You might like ' || pick_title else pick_title || ' hoşuna gidebilir' end,
    case when en then 'You finished ' || src_title || '. People who liked it also enjoyed this.'
         else src_title || ' bitti. Onu sevenler bunu da beğendi.' end,
    '/media/' || pick.id);
  return new;
exception when others then
  -- Öneri bulunamazsa kütüphane kaydı asla engellenmez.
  return new;
end; $$;


create or replace function restore_my_data(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d jsonb := coalesce(p->'data', '{}'::jsonb);
  n_lib int := 0; n_rev int := 0; n_lists int := 0; n_follow int := 0; n_people int := 0;
  l jsonb;
  new_list uuid;
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then raise exception 'no_profile'; end if;
  if coalesce(p->>'format', '') <> 'momenta-export/1' then raise exception 'bad_format'; end if;
  perform set_config('momenta.restoring', 'on', true);

  insert into user_library
  select (jsonb_populate_record(null::user_library, (r - 'media') || jsonb_build_object('user_id', uid))).*
  from (select r from jsonb_array_elements(coalesce(d->'user_library', '[]')) r limit 10000) x
  where exists (select 1 from media_items m where m.id::text = r->>'media_id')
  on conflict (user_id, media_id) do nothing;
  get diagnostics n_lib = row_count;

  insert into reviews
  select (jsonb_populate_record(null::reviews,
           (r - 'media' - 'id') || jsonb_build_object('user_id', uid, 'id', gen_random_uuid()))).*
  from (select r from jsonb_array_elements(coalesce(d->'reviews', '[]')) r limit 2000) x
  where exists (select 1 from media_items m where m.id::text = r->>'media_id')
  on conflict (user_id, media_id) do nothing;
  get diagnostics n_rev = row_count;

  for l in select r from jsonb_array_elements(coalesce(d->'lists', '[]')) r limit 200 loop
    continue when exists (select 1 from lists where user_id = uid and title = l->>'title');
    insert into lists (user_id, title, description, is_public, cover_url)
    values (uid, left(l->>'title', 200), l->>'description', coalesce((l->>'is_public')::boolean, true), l->>'cover_url')
    returning id into new_list;
    insert into list_items (list_id, media_id, position, note)
    select new_list, (i->>'media_id')::uuid, coalesce((i->>'position')::int, 0), i->>'note'
    from jsonb_array_elements(coalesce(l->'items', '[]')) i
    where exists (select 1 from media_items m where m.id::text = i->>'media_id')
    on conflict do nothing;
    n_lists := n_lists + 1;
  end loop;

  insert into follows (follower_id, following_id)
  select uid, p2.id
  from (select r->>'following_id' fid from jsonb_array_elements(coalesce(d->'follows', '[]')) r limit 2000) x
  join profiles p2 on p2.id::text = x.fid
  where p2.id <> uid and not is_blocked_between(uid, p2.id)
  on conflict do nothing;
  get diagnostics n_follow = row_count;

  insert into person_follows
  select (jsonb_populate_record(null::person_follows, r || jsonb_build_object('user_id', uid))).*
  from (select r from jsonb_array_elements(coalesce(d->'person_follows', '[]')) r limit 1000) x
  on conflict do nothing;
  get diagnostics n_people = row_count;

  return jsonb_build_object('library', n_lib, 'reviews', n_rev, 'lists', n_lists, 'follows', n_follow, 'people', n_people);
end; $$;
revoke execute on function restore_my_data(jsonb) from public, anon;
grant execute on function restore_my_data(jsonb) to authenticated;
