import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Yeni kullanıcıda "Arkadaş bul" adımı zevk seçiminden sonra bir kez açılır (akış boş kalmasın).
 * Döner: bu kullanıcıya şimdi gösterilmeli mi (ilk çağrıda true, sonra hep false).
 */
export async function takeFindFriendsPrompt(userId: string): Promise<boolean> {
  const key = `friends-prompted:${userId}`;
  try {
    if (await AsyncStorage.getItem(key)) return false;
    await AsyncStorage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}
