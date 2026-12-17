import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Profile } from "@/providers/auth-provider";

/**
 * Son görülen profil, cihazda (yalnızca bu kullanıcının kendi profili). Uygulama soğuk açılışta profili sunucudan
 * beklemeden bununla açılır; güncel hali arka planda gelir. Ağ yokken de uygulama profil ekranına düşmez.
 */
const KEY = "momenta.profile.v1";

export async function loadCachedProfile(userId: string): Promise<Profile | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const p = raw ? (JSON.parse(raw) as Profile) : null;
    return p && p.id === userId ? p : null;
  } catch {
    return null;
  }
}

export async function saveCachedProfile(p: Profile | null): Promise<void> {
  try {
    if (p) await AsyncStorage.setItem(KEY, JSON.stringify(p));
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // Önbellek yazılamazsa bir sonraki açılış sunucuyu bekler; sorun değil.
  }
}
