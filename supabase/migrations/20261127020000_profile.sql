-- Profil: avatar deposu ve kütüphane istatistikleri.

-- Herkese açık okunur avatar deposu; herkes yalnızca kendi klasörüne (<user_id>/...) yazar.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatar yükle (kendi klasörü)" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar güncelle (kendi klasörü)" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar sil (kendi klasörü)" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Kütüphane özeti: tür × durum × sahiplik başına sayı ve toplam oynama süresi.
create or replace function library_stats(p_user_id uuid)
returns table (type media_type, status library_status, owned boolean, items bigint, playtime_minutes bigint)
language sql
stable
set search_path = public
as $$
  select m.type, l.status, l.owned, count(*), coalesce(sum(l.playtime_minutes), 0)
  from user_library l
  join media_items m on m.id = l.media_id
  where l.user_id = p_user_id
  group by m.type, l.status, l.owned;
$$;

grant execute on function library_stats(uuid) to anon, authenticated;
