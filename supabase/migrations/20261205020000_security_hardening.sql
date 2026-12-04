-- Güvenlik sıkılaştırması (proje taraması, 2026-12-05).

-- 1) Profiller: oturum açmamış ziyaretçi yalnızca herkese açık sütunları görür. Kişisel tercihler (sessize alınan
--    bildirimler, gizlenen türler, okundu bilgisi, dil, ülke, davet eden) yalnızca sahibine `my_profile_private()`
--    ile döner. Oturum açmış kullanıcılar için aynı kısıt, eski uygulama sürümleri güncellendikten sonra ayrı
--    migration'la gelecek (docs/later.md: "Profil sütunları 2. adım").
revoke select on profiles from anon;
grant select (id, username, display_name, avatar_url, created_at, is_supporter, pinned_creation_id) on profiles to anon;

create or replace function my_profile_private()
returns table (country text, hidden_types text[], muted_push text[], hide_read_receipts boolean, locale text)
language sql
stable
security definer
set search_path = public
as $$
  select p.country, p.hidden_types, p.muted_push, p.hide_read_receipts, p.locale
  from profiles p
  where p.id = auth.uid();
$$;
revoke execute on function my_profile_private() from public, anon;
grant execute on function my_profile_private() to authenticated;

-- 2) Steam / Xbox bağlama: tarayıcı akışı kimliği burada bekletir; hesap ancak isteği başlatan kullanıcı kendi
--    oturumuyla tek kullanımlık kodu onaylayınca bağlanır (`link-confirm`). Başkasına gönderilen bağlantı isteğiyle
--    kurbanın oyun hesabı saldırganın hesabına bağlanamaz.
create table if not exists pending_links (
  code uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  platform text not null check (platform in ('steam', 'xbox')),
  external_user_id text not null,
  display_name text,
  avatar_url text,
  app_key text,
  created_at timestamptz not null default now()
);
alter table pending_links enable row level security;
-- Politika yok: yalnızca service_role (Edge Function) erişir.
revoke all on pending_links from anon, authenticated;

-- 3) Yetkiler: `revoke … from public` ziyaretçinin (anon) kendi yetkisini kaldırmaz. İçeride yetki kontrolü olan
--    fonksiyonlar için ek önlem olarak ziyaretçiden de alınır.
revoke execute on function admin_list() from anon;
revoke execute on function admin_set(text, boolean) from anon;
revoke execute on function admin_set_membership(text, text, boolean, int, text) from anon;
revoke execute on function admin_list_memberships() from anon;
revoke execute on function admin_start_promo_free(uuid) from anon;
revoke execute on function admin_feature_creation(uuid, int, text) from anon;
revoke execute on function admin_ai_costs(int) from anon;
revoke execute on function admin_ai_top_users(int) from anon;
revoke execute on function admin_provider_alerts() from anon;
revoke execute on function set_age_band(text, text) from anon;
revoke execute on function add_group_members(uuid, uuid[]) from public, anon;
revoke execute on function create_chat_group(text, uuid, uuid, uuid[]) from public, anon;
revoke execute on function import_library(jsonb) from public, anon;
grant execute on function add_group_members(uuid, uuid[]) to authenticated;
grant execute on function create_chat_group(text, uuid, uuid, uuid[]) to authenticated;
grant execute on function import_library(jsonb) to authenticated;

-- 4) Öneri sohbeti katılımcı kontrolü: başka bir kullanıcı adına sorgulanamaz (is_group_member'daki gibi).
create or replace function is_recommendation_participant(p_rec uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is null or auth.uid() <> p_user then false
    else exists (
      select 1 from recommendations r
      where r.id = p_rec and p_user in (r.from_user, r.to_user)
        and not is_blocked_between(r.from_user, r.to_user)
    )
  end;
$$;

-- 5) Eski beğeni tabloları da engellenen kişileri gizlesin (yeni beğeni tablolarındaki gibi).
drop policy if exists "beğeniler okunabilir" on review_likes;
create policy "beğeniler okunabilir" on review_likes for select using (not is_blocked_between(auth.uid(), user_id));
drop policy if exists "beğeniler görünür" on meme_likes;
create policy "beğeniler görünür" on meme_likes for select using (not is_blocked_between(auth.uid(), user_id));
drop policy if exists "eser beğenileri görünür" on creation_likes;
create policy "eser beğenileri görünür" on creation_likes for select using (not is_blocked_between(auth.uid(), user_id));
