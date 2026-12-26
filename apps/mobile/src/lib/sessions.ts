import { supabase } from "@/lib/supabase";

/**
 * Şifre değişince diğer cihazlardaki oturumlar kapanır: şifresini, hesabına giren biri yüzünden değiştiren kişi
 * korunsun. Şifre zaten değişti; bu adım başarısız olursa kullanıcıya hata gösterilmez.
 */
export async function signOutOtherDevices(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return;
  const userId = (await supabase.auth.getSession()).data.session?.user.id;
  if (!userId) return;
  const { forgetPushDevices } = await import("@/lib/push");
  await forgetPushDevices(userId, "others").catch(() => {});
}
