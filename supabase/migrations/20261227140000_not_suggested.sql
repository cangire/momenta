-- "Bunu bana önerme": kişinin önerilerde görmek istemediği içerikler. Arama, kütüphane ve arkadaş paylaşımları etkilenmez.
-- Yalnızca sahibi görür.
create table not_suggested (
  user_id uuid not null references profiles (id) on delete cascade,
  media_id uuid not null references media_items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, media_id)
);
create index not_suggested_media_idx on not_suggested (media_id);
alter table not_suggested enable row level security;
create policy "kendi önerilmeyenlerini okur" on not_suggested for select to authenticated using (user_id = (select auth.uid()));
create policy "kendi önerilmeyenlerini ekler" on not_suggested for insert to authenticated with check (user_id = (select auth.uid()));
create policy "kendi önerilmeyenlerini siler" on not_suggested for delete to authenticated using (user_id = (select auth.uid()));
revoke all on not_suggested from anon, authenticated;
grant select, insert, delete on not_suggested to authenticated;

-- Hesabı sıfırla: önerilmeyenler de silinir.
create or replace function reset_my_account()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n_library int; n_reviews int; n_memes int; n_creations int; n_lists int;
begin
  if uid is null then raise exception 'Giriş gerekli'; end if;
  delete from review_likes where user_id = uid;
  delete from review_replies where user_id = uid;
  delete from reviews where user_id = uid;
  get diagnostics n_reviews = row_count;
  delete from user_library where user_id = uid;
  get diagnostics n_library = row_count;
  delete from meme_likes where user_id = uid;
  delete from meme_stars where user_id = uid;
  delete from memes where user_id = uid;
  get diagnostics n_memes = row_count;
  delete from creation_likes where user_id = uid;
  delete from comments where user_id = uid;
  delete from creations where user_id = uid;
  get diagnostics n_creations = row_count;
  delete from list_likes where user_id = uid;
  delete from lists where user_id = uid;
  get diagnostics n_lists = row_count;
  delete from user_genres where user_id = uid;
  delete from not_suggested where user_id = uid;
  delete from suggestion_cache where user_id = uid;
  delete from assistant_cache where user_id = uid;
  return jsonb_build_object('library', n_library, 'reviews', n_reviews, 'memes', n_memes,
                            'creations', n_creations, 'lists', n_lists);
end; $$;
