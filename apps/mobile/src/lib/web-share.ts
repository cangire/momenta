import type { ShareAction, ShareContent } from "react-native";

import { t } from "@/lib/i18n";

/**
 * react-native-web'in `Share.share`'i tarayıcının paylaşma özelliğini (navigator.share) kullanır; olmayan yerde
 * (Firefox, çoğu bilgisayar tarayıcısı) hata verip sessizce hiçbir şey yapmaz. Webde: paylaşma varsa o, yoksa ya da
 * reddedilirse metin / bağlantı panoya kopyalanır ve "Panoya kopyalandı" denir. Kullanıcı paylaşmayı kapatırsa
 * (AbortError) kopyalanmaz.
 */
type Nav = {
  share?: (d: { title?: string; text?: string; url?: string }) => Promise<void>;
  clipboard?: { writeText: (s: string) => Promise<void> };
};
type Env = { navigator: Nav; alert: (m: string) => void };

/** Panoya yazılacak metin: mesaj (bağlantıyı içermiyorsa sonuna bağlantı eklenir) ya da yalnızca bağlantı. */
export function shareText(content: ShareContent): string {
  const message = "message" in content ? (content.message ?? "") : "";
  const url = "url" in content ? (content.url ?? "") : "";
  if (!message) return url;
  return url && !message.includes(url) ? `${message}\n${url}` : message;
}

export async function webShare(content: ShareContent, env: Env = window as unknown as Env): Promise<ShareAction> {
  const nav = env.navigator;
  if (nav.share) {
    try {
      const message = "message" in content ? content.message : undefined;
      const url = "url" in content ? content.url : undefined;
      await nav.share({ title: content.title, text: message, url: url && message?.includes(url) ? undefined : url });
      return { action: "sharedAction" };
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return { action: "dismissedAction" };
    }
  }
  const text = shareText(content);
  if (!text || !nav.clipboard) throw new Error("Share is not supported in this browser");
  await nav.clipboard.writeText(text);
  env.alert(`${t("common.copiedTitle")}\n\n${t("common.copiedBody")}`);
  return { action: "sharedAction" };
}

/** Webde `Share.share`'i bir kez değiştir (uygulama açılışında). */
export function installWebShare(share: { share: unknown }) {
  share.share = (content: ShareContent) => webShare(content);
}
