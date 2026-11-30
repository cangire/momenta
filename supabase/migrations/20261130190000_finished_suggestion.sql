-- "X'i bitirdin, Y'yi de sevebilirsin": kütüphanede bir şey tamamlanınca (puanı yoksa ya da 7+), aynı türden, en çok
-- ortak tür etiketi taşıyan ve topluluğun beğendiği, kişinin kütüphanesinde olmayan bir öneri bildirimi.
-- Kişi başına günde en fazla bir; push'u Bildirim ayarlarından ("suggestion") kapatılabilir.
create or replace function on_library_finished_suggest() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  src media_items;
  pick record;
  en boolean;
  src_title text;
  pick_title text;
begin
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

drop trigger if exists library_finished_suggest on user_library;
create trigger library_finished_suggest after insert or update of status on user_library
  for each row execute function on_library_finished_suggest();
