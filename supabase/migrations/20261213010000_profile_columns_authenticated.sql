-- Profil sütunları 2. adım (20261205020000_security_hardening.sql'in devamı). Kişisel tercih sütunları (ülke, gizlenen
-- türler, sessize alınan bildirimler, okundu bilgisi, dil, davet eden) artık oturum açmış kullanıcılara da kapalı;
-- sahibi bunları `my_profile_private()` ile okur. Kontrol (2026-12-13): uygulama ve Edge Function'lar (service_role)
-- bu sütunları doğrudan okumuyor; bunları kullanan SQL fonksiyonları security definer; profiles'ı okuyan
-- security invoker fonksiyonları, politika ya da görünüm bu sütunlara dokunmuyor. Yazma yetkileri (update / insert)
-- değişmiyor.
revoke select on profiles from authenticated;
grant select (id, username, display_name, avatar_url, created_at, is_supporter, pinned_creation_id) on profiles to authenticated;
