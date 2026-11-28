import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

/**
 * Oturum anahtarlarını iOS Keychain / Android Keystore'da (expo-secure-store) saklayan depolama.
 * SecureStore öğe başına küçük değerler için tasarlandığından değer parçalara bölünür.
 * Eski sürümde AsyncStorage'a (şifresiz) yazılmış oturum ilk okumada taşınır ve oradan silinir.
 */
const CHUNK = 1800;
const keyOf = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");

async function readSecure(key: string): Promise<string | null> {
  const k = keyOf(key);
  const count = await SecureStore.getItemAsync(`${k}.n`);
  if (!count) return null;
  const parts = await Promise.all(
    Array.from({ length: Number(count) }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`)),
  );
  return parts.some((p) => p === null) ? null : parts.join("");
}

async function removeSecure(key: string) {
  const k = keyOf(key);
  const count = Number((await SecureStore.getItemAsync(`${k}.n`)) ?? 0);
  await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(`${k}.${i}`)));
  await SecureStore.deleteItemAsync(`${k}.n`);
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const value = await readSecure(key);
    if (value !== null) return value;
    // Eski (şifresiz) kayıt: güvenli depoya taşı.
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) {
      await secureStorage.setItem(key, legacy);
      await AsyncStorage.removeItem(key);
    }
    return legacy;
  },
  async setItem(key: string, value: string): Promise<void> {
    await removeSecure(key);
    const k = keyOf(key);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, "g")) ?? [""];
    await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${k}.${i}`, p)));
    await SecureStore.setItemAsync(`${k}.n`, String(parts.length));
  },
  async removeItem(key: string): Promise<void> {
    await removeSecure(key);
    await AsyncStorage.removeItem(key);
  },
};
