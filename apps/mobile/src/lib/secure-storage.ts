import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";


/**
 * Oturum anahtarlarını iOS Keychain / Android Keystore'da (expo-secure-store) saklayan depolama.
 * SecureStore öğe başına küçük değerler için tasarlandığından değer parçalara bölünür.
 * Eski sürümde AsyncStorage'a (şifresiz) yazılmış oturum ilk okumada taşınır ve oradan silinir.
 */
const CHUNK = 1800;

/** Geç yüklenir: bu dosya Supabase istemcisiyle birlikte en başta yükleniyor, Sentry'yi oraya taşımayalım. */
function logError(e: unknown, where: string) {
  void import("@/lib/report-error").then((m) => m.logError(e, where));
}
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

/**
 * Keychain okunamazsa (ör. cihaz kilitliyken ya da yetki hatası) oturum yokmuş gibi davranılır: yoksa oturum
 * yüklemesi hiç bitmiyor, uygulama yükleme ekranında kalıyordu.
 */
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return await readItem(key);
    } catch (e) {
      logError(e, "secureStorage.getItem");
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      await writeItem(key, value);
    } catch (e) {
      logError(e, "secureStorage.setItem");
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      await removeSecure(key);
    } catch (e) {
      logError(e, "secureStorage.removeItem");
    }
    await AsyncStorage.removeItem(key).catch(() => {});
  },
};

async function readItem(key: string): Promise<string | null> {
  const value = await readSecure(key);
  if (value !== null) return value;
  // Eski (şifresiz) kayıt: güvenli depoya taşı.
  const legacy = await AsyncStorage.getItem(key);
  if (legacy !== null) {
    await writeItem(key, legacy);
    await AsyncStorage.removeItem(key);
  }
  return legacy;
}

async function writeItem(key: string, value: string): Promise<void> {
  await removeSecure(key);
  const k = keyOf(key);
  const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, "g")) ?? [""];
  await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${k}.${i}`, p)));
  await SecureStore.setItemAsync(`${k}.n`, String(parts.length));
}
