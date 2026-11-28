import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";

/**
 * Bu cihazda kayıtlı hesaplar (Instagram'daki gibi hesap değiştirme). Her hesabın son yenileme anahtarı
 * SecureStore'da şifreli tutulur; geçişte o anahtarla oturum açılır. Web'de yok (tek hesap).
 */
export interface SavedAccount {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  refreshToken: string;
}

const KEY = "momenta.accounts.v1";
export const accountsSupported = Platform.OS !== "web";

export async function getSavedAccounts(): Promise<SavedAccount[]> {
  if (!accountsSupported) return [];
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as SavedAccount[]) : [];
  } catch {
    return [];
  }
}

async function write(list: SavedAccount[]) {
  if (!accountsSupported) return;
  await SecureStore.setItemAsync(KEY, JSON.stringify(list.slice(0, 5)));
}

/** Etkin hesabı kaydet / güncelle (yenileme anahtarı her yenilemede değişir). */
export async function rememberAccount(a: SavedAccount) {
  const list = await getSavedAccounts();
  await write([a, ...list.filter((x) => x.userId !== a.userId)]);
}

export async function forgetAccount(userId: string) {
  const list = await getSavedAccounts();
  await write(list.filter((x) => x.userId !== userId));
}

/**
 * Başka bir kayıtlı hesaba geç: önce bu cihazın bildirim kaydı bırakılır (yeni hesapta yeniden kaydolur),
 * sonra o hesabın yenileme anahtarıyla oturum açılır. Anahtar geçersizse (çıkış yapılmış, süresi dolmuş)
 * hesap listeden düşer ve false döner.
 */
export async function switchToAccount(target: SavedAccount): Promise<boolean> {
  const { unregisterPush } = await import("@/lib/push");
  await unregisterPush().catch(() => {});
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: target.refreshToken });
  if (error || !data.session) {
    await forgetAccount(target.userId);
    return false;
  }
  return true;
}

/** Yeni hesap eklemek için: bu cihazda oturumu kapat ama sunucuda iptal etme (kayıtlı anahtar geçerli kalsın). */
export async function signOutForAdding() {
  const { unregisterPush } = await import("@/lib/push");
  await unregisterPush().catch(() => {});
  await supabase.auth.signOut({ scope: "local" });
}
