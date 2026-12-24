-- KLIPY (2026-12-23): GIF'in üstüne yazı / çıkartma ve ses eklemek standart izne dahil değil. Yeni uygulama bunları
-- sunmaz; eski sürümlerden gelen paylaşım da burada durur. Eski kayıtlar silinmez, uygulama katman ve sesi göstermez.
create or replace function memes_klipy_plain() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Yedekten geri yükleme (restore_data): eski kayıtlar olduğu gibi döner.
  if current_setting('momenta.restoring', true) = 'on' then return new; end if;
  if new.image_url ~ '^https://static[0-9]*\.klipy\.com/'
     and (new.audio_url is not null or coalesce(new.overlays, '[]'::jsonb) <> '[]'::jsonb) then
    raise exception 'Bu GIF''in üstünde yazı, çıkartma ve ses kullanılamaz; GIF''i olduğu gibi paylaşabilirsin';
  end if;
  return new;
end; $$;
revoke all on function memes_klipy_plain() from public, anon, authenticated;

create trigger memes_klipy_plain before insert or update of image_url, audio_url, overlays on memes
  for each row execute function memes_klipy_plain();
