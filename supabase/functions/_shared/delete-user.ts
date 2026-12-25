import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { revokeAppleToken } from "./apple-revoke.ts";

/**
 * Hesabı kalıcı olarak siler: profil fotoğrafı dosyaları, Apple bağlantısı ve auth.users (gerisi zincirleme silinir).
 * Kişinin kendi isteği (delete-account) ve kapatılalı 30 günü geçen hesaplar (storage-cleanup) buradan geçer.
 */
export async function deleteUserCompletely(db: SupabaseClient, userId: string, revoke = revokeAppleToken) {
  const { data: files } = await db.storage.from("avatars").list(userId);
  if (files?.length) await db.storage.from("avatars").remove(files.map((f) => `${userId}/${f.name}`));

  const { data: apple } = await db.from("apple_tokens").select("refresh_token").eq("user_id", userId).maybeSingle();
  if (apple?.refresh_token) console.log(`Apple bağlantısı: ${await revoke(apple.refresh_token)}`);

  const { error } = await db.auth.admin.deleteUser(userId);
  if (error) throw error;
}
