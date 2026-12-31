import { router } from "expo-router";
import { Alert } from "react-native";

import { ChatPicker } from "@/components/chat-picker";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { startChat } from "@/lib/social";

/** Kişiyle sohbeti aç (öneri gerekmez); açılamazsa söyler. */
export async function openChatWith(userId: string, before?: () => void) {
  try {
    const id = await startChat(userId);
    before?.();
    const go = () => router.push({ pathname: "/recommendation/[id]", params: { id } });
    // Pencere kapanırken geçiş iOS'ta yutulabiliyor.
    if (before) setTimeout(go, 350);
    else go();
  } catch (e) {
    logError(e, "startChat");
    Alert.alert(t("chatPicker.openFailed"), t("chatPicker.openFailedBody"));
  }
}

/** Mesajlar → Yeni mesaj: kişi seç, sohbet açılsın. */
export function NewChatSheet({ onClose }: { onClose: () => void }) {
  return <ChatPicker title={t("inbox.newMessage")} onPick={(c) => openChatWith(c.id, onClose)} onClose={onClose} />;
}
