-- Müzik kaynağı Deezer'dan (ticari kullanım ve önizlemelerin widget dışında çalınması yasak) Apple Music'e (iTunes
-- Search API) geçti. Deezer'dan gelen katalog kayıtları silinir: hiçbiri kütüphane, liste, yorum, öneri, mem ya da
-- sohbette kullanılmıyor (2026-12-03 itibarıyla 587 kayıt, 0 başvuru); kimlik eşlemeleri ve bağlantılar birlikte
-- silinir. Ana sayfanın eski Deezer listesi önbelleği de silinir.
delete from media_items m
where m.metadata ? 'deezer_id'
  and not exists (select 1 from user_library x where x.media_id = m.id)
  and not exists (select 1 from list_items x where x.media_id = m.id)
  and not exists (select 1 from reviews x where x.media_id = m.id)
  and not exists (select 1 from recommendations x where x.media_id = m.id)
  and not exists (select 1 from memes x where x.media_id = m.id)
  and not exists (select 1 from creations x where x.media_id = m.id)
  and not exists (select 1 from chat_groups x where x.media_id = m.id)
  and not exists (select 1 from chat_group_messages x where x.media_id = m.id)
  and not exists (select 1 from group_events x where x.media_id = m.id)
  and not exists (select 1 from sponsored_placements x where x.media_id = m.id);
delete from external_ids where source = 'deezer';
delete from home_cache where key = 'music' or key like 'music:%';
