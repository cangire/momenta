import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { styles } from "@/components/reels/styles";
import { colors } from "@/constants/colors";
import { success } from "@/lib/haptics";
import { getMyGroups, sendGroupMessage, type GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";

/**
 * Hazır bir metni (ör. yıl özeti) sohbetlerinden birine gönder. Birebir sohbetler de grup olarak tutulduğu için
 * "özelden atmak" da buradan; hiç sohbet yoksa yeni sohbet başlatma.
 */
export function SendToChatSheet({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [sending, setSending] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMyGroups()
      .then((g) => !cancelled && setGroups(g))
      .catch((e) => {
        logError(e, "sendToChat.load");
        if (!cancelled) setGroups([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function send(g: GroupSummary) {
    setSending(g.id);
    try {
      await sendGroupMessage(g.id, body, false);
      success();
      onClose();
      Alert.alert(t("yearSummary.sentTitle"), t("yearSummary.sentBody", { name: g.name }), [
        { text: t("common.ok") },
        {
          text: t("yearSummary.goChat"),
          onPress: () => router.push({ pathname: "/group/[id]", params: { id: g.id } }),
        },
      ]);
    } catch (e) {
      logError(e, "sendToChat.send");
      Alert.alert(t("yearSummary.sendFailed"));
    } finally {
      setSending(null);
    }
  }

  function newChat() {
    onClose();
    router.push("/group-new");
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false} onAccessibilityEscape={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
          <SafeAreaView edges={["bottom"]}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {title}
            </Text>
            {groups === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : groups.length === 0 ? (
              <Text style={styles.sheetSub}>{t("yearSummary.noChats")}</Text>
            ) : (
              groups.slice(0, 10).map((g) => (
                <Pressable
                  key={g.id}
                  onPress={() => send(g)}
                  disabled={sending !== null}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons
                    name={g.memberCount <= 2 ? "person-outline" : "people-outline"}
                    size={22}
                    color={colors.accent}
                  />
                  <Text style={styles.optionText} numberOfLines={1}>
                    {g.name}
                  </Text>
                  {sending === g.id ? (
                    <ActivityIndicator color={colors.accent} />
                  ) : (
                    <Ionicons name="send" size={16} color={colors.textMuted} />
                  )}
                </Pressable>
              ))
            )}
            <Pressable
              onPress={newChat}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
              <Text style={styles.optionText}>{t("yearSummary.newChat")}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
