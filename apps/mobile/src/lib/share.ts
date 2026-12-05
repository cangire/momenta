import { Share } from "react-native";

import { trackEvent } from "@/lib/usage";

/**
 * Paylaşılabilir bağlantılar: uygulama dışına (WhatsApp, Instagram, X…) gönderilen bağlantı herkese açık web
 * sayfasına gider (EAS Hosting, `src/app/s/[kind]/[id].tsx`). Uygulama yüklüyse iOS bağlantıyı doğrudan uygulamada
 * açar (Universal Links); değilse önizleme ve App Store düğmesi görünür.
 */
export const SHARE_BASE_URL = (process.env.EXPO_PUBLIC_SHARE_URL ?? "https://cangires-team-momenta.expo.app").replace(/\/$/, "");
export const APP_STORE_URL = process.env.EXPO_PUBLIC_APP_STORE_URL ?? null;

export type ShareKind = "user" | "list" | "creation" | "meme";

export const shareUrl = (kind: ShareKind, id: string) => `${SHARE_BASE_URL}/s/${kind}/${encodeURIComponent(id)}`;

/** Sistem paylaşım menüsü: kısa metin + bağlantı. */
export async function shareLink(kind: ShareKind, id: string, text: string) {
  trackEvent(`action:share.${kind}`);
  const url = shareUrl(kind, id);
  await Share.share({ message: `${text}\n${url}`, url }).catch(() => {});
}

/** Uygulamadaki karşılığı (paylaşım sayfası oturum açmış kişiyi buraya yönlendirir). */
export function inAppPath(kind: ShareKind, id: string) {
  switch (kind) {
    case "user":
      return { pathname: "/user/[username]" as const, params: { username: id } };
    case "list":
      return { pathname: "/list/[id]" as const, params: { id } };
    case "creation":
      return { pathname: "/creation/[id]" as const, params: { id } };
    case "meme":
      return { pathname: "/meme/[id]" as const, params: { id } };
  }
}
