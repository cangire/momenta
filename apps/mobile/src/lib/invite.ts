import AsyncStorage from "@react-native-async-storage/async-storage";
import { Share } from "react-native";

import { t } from "@/lib/i18n";
import { shareUrl } from "@/lib/share";
import { supabase } from "@/lib/supabase";
import { trackEvent } from "@/lib/usage";

const KEY = "momenta.pendingInvite";

/** Davet bağlantısı: kendi profil bağlantın + `?invite=1`. Açan kişi kayıt olursa davet eden sen görünürsün. */
export const inviteUrl = (username: string) => `${shareUrl("user", username)}?invite=1`;

export async function shareInvite(username: string) {
  trackEvent("action:share.invite");
  const url = inviteUrl(username);
  await Share.share({ message: `${t("invite.shareText")}\n${url}`, url }).catch(() => {});
}

/** Oturumsuz açılan davet bağlantısındaki kullanıcı adını kayıt sonrasına saklar. */
export async function rememberInviter(username: string) {
  await AsyncStorage.setItem(KEY, username).catch(() => {});
}

export async function pendingInviter(): Promise<string | null> {
  return AsyncStorage.getItem(KEY).catch(() => null);
}

/** Profil oluşturulduktan sonra: davet edeni kaydeder, karşılıklı takip + bildirim (sunucuda). */
export async function acceptInvite(username: string) {
  const { data } = await supabase.rpc("accept_invite", { p_username: username });
  await AsyncStorage.removeItem(KEY).catch(() => {});
  return data as string | null;
}
