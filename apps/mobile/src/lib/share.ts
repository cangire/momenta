import { Share } from "react-native";

import { trackEvent } from "@/lib/usage";

/**
 * Paylaşılabilir bağlantılar: uygulama dışına (WhatsApp, Instagram, X…) gönderilen bağlantı mymomenta.app'teki hafif
 * paylaşım sayfasına gider (Cloudflare Worker, `share-worker/`): ~10 KB HTML, bağlantı önizlemesi (og:*), "Uygulamada
 * aç" ve "Web'de aç". Eski expo.app/s/… bağlantıları tam web uygulamasındaki `src/app/s/[kind]/[id].tsx` ile
 * çalışmaya devam eder (iOS'ta Universal Links ile uygulamada da açılır).
 */
export const SHARE_BASE_URL = (process.env.EXPO_PUBLIC_SHARE_URL ?? "https://mymomenta.app").replace(/\/$/, "");
export const APP_STORE_URL = process.env.EXPO_PUBLIC_APP_STORE_URL ?? null;

export type ShareKind = "user" | "list" | "creation" | "meme" | "group";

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
    case "group":
      return { pathname: "/join/[code]" as const, params: { code: id } };
  }
}
