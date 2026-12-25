import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { router } from "expo-router";
import { Platform } from "react-native";

import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

// Uygulama açıkken gelen bildirimler de üstte görünsün.
if (Platform.OS !== "web")
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });

export type PushStatus = "registered" | "denied" | "unsupported" | "error";

/**
 * Bildirim izni ister, Expo push anahtarını alır ve kullanıcının cihazı olarak kaydeder.
 * Expo Go uzaktan bildirimleri desteklemediği için orada "unsupported" döner — geliştirme build'i gerekir.
 */
export async function registerForPush(userId: string): Promise<PushStatus> {
  if (Platform.OS === "web" || !Device.isDevice) return "unsupported";
  if (Constants.executionEnvironment === "storeClient") return "unsupported"; // Expo Go

  if (Platform.OS === "android") {
    // Sunucu (send-push) bildirim türüne göre kanal seçer: mesajlar ve aramalar yüksek öncelikli (ekranda belirir).
    await Promise.all([
      Notifications.setNotificationChannelAsync("default", {
        name: "Momenta",
        importance: AndroidImportance.DEFAULT,
      }),
      Notifications.setNotificationChannelAsync("messages", {
        name: t("push.channelMessages"),
        importance: AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync("calls", {
        name: t("push.channelCalls"),
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 400, 300, 400],
      }),
    ]);
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== "granted") return "denied";

  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase
      .from("push_tokens")
      .upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
    if (error) throw error;
    return "registered";
  } catch (e) {
    console.warn("Push kaydı başarısız:", e);
    return "error";
  }
}

/** Çıkış yaparken bu cihazın anahtarını sil — başkası giriş yaparsa önceki kullanıcının bildirimleri gelmesin. */
export async function unregisterPush(): Promise<void> {
  try {
    if (Platform.OS === "web" || Constants.executionEnvironment === "storeClient" || !Device.isDevice) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.from("push_tokens").delete().eq("token", token);
  } catch {
    // yoksay
  }
}

/**
 * Oturumu kapatılan cihazlara bildirim gitmesin: `all` hesabın bütün cihaz kayıtlarını, `others` bu cihazınki dışındakileri
 * siler. Bu cihazın anahtarı okunamazsa hepsi silinir (uygulama açılınca yeniden kaydolur).
 */
export async function forgetPushDevices(userId: string, which: "all" | "others"): Promise<void> {
  let mine: string | null = null;
  if (which === "others" && Platform.OS !== "web" && Device.isDevice) {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    mine = await Notifications.getExpoPushTokenAsync({ projectId }).then(
      (r) => r.data,
      () => null,
    );
  }
  const q = supabase.from("push_tokens").delete().eq("user_id", userId);
  await (mine ? q.neq("token", mine) : q);
}

/** Bildirime dokununca ilgili ekrana git (uygulama kapalıyken açılış dahil). */
export function listenForNotificationTaps(): () => void {
  // Web'de yerel bildirim modülü yok (yalnızca web önizlemesi için).
  if (Platform.OS === "web") return () => {};
  const open = (response: Notifications.NotificationResponse | null) => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === "string" && url.startsWith("/")) router.push(url as never);
  };
  Notifications.getLastNotificationResponseAsync().then(open);
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}
