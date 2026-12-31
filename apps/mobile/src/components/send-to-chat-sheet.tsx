import { router } from "expo-router";
import { Alert } from "react-native";

import { ChatPicker, type ChatChoice } from "@/components/chat-picker";
import type { ChatTarget } from "@/lib/chat-posts";
import { success } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";

/** Bir şeyi (yıl özeti, akıştaki paylaşım) bir kişiye ya da gruba gönder; ne gönderileceğini `onSend` belirler. */
export function SendToChatSheet({
  title,
  sentBody,
  onSend,
  onClose,
}: {
  title: string;
  /** Gönderilince gösterilen cümle. */
  sentBody: (chatName: string) => string;
  /** Gönderilen sohbetin kimliğini döndürür ("Sohbete git" onu açar). */
  onSend: (to: ChatTarget) => Promise<string>;
  onClose: () => void;
}) {
  async function send(c: ChatChoice) {
    try {
      const id = await onSend({ kind: c.kind, id: c.id });
      success();
      onClose();
      const pathname = c.kind === "group" ? "/group/[id]" : "/recommendation/[id]";
      // Sistem uyarısı pencere kapanırken açılırsa iOS'ta görünmeyebiliyor.
      setTimeout(
        () =>
          Alert.alert(t("sendToChat.sentTitle"), sentBody(c.name), [
            { text: t("common.ok") },
            { text: t("sendToChat.goChat"), onPress: () => router.push({ pathname, params: { id } }) },
          ]),
        350,
      );
    } catch (e) {
      logError(e, "sendToChat.send");
      Alert.alert(t("sendToChat.sendFailed"));
    }
  }

  return (
    <ChatPicker
      title={title}
      withGroups
      onPick={send}
      onClose={onClose}
      onNewGroup={() => {
        onClose();
        setTimeout(() => router.push("/group-new"), 350);
      }}
    />
  );
}
