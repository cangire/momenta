import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Modal, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { RecommendButton } from "@/components/recommend-button";
// Zemin hep siyah: gündüz görünümünde de gece renkleri.
import { night as colors } from "@/constants/colors";
import { getMyGroups, sendGroupMessage, type GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { togetherQuestion, type Reel } from "@/lib/reels";

import { styles } from "./styles";

/** Gönder: arkadaşa öner (mevcut öneri sohbeti) ya da bir gruba "bunu izleyelim mi?" kartı. */
export function ShareSheet({ reel, onClose }: { reel: Reel; onClose: () => void }) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  const question = togetherQuestion(reel.type);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMyGroups()
        .then((g) => !cancelled && setGroups(g))
        .catch(() => !cancelled && setFailed(true));
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [attempt]),
  );

  async function sendToGroup(g: GroupSummary) {
    setSending(g.id);
    try {
      await sendGroupMessage(g.id, question, false, undefined, reel.mediaId);
      onClose();
      Alert.alert(t("reels.sentTitle"), t("reels.sentBody", { name: g.name }), [
        { text: t("common.ok") },
        {
          text: t("reels.goGroup"),
          onPress: () => router.push({ pathname: "/group/[id]", params: { id: g.id } }),
        },
      ]);
    } catch {
      Alert.alert(t("reels.sendFailed"), t("reels.tryAgain"));
    } finally {
      setSending(null);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false} onAccessibilityEscape={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
          <SafeAreaView edges={["bottom"]}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {reel.title}
            </Text>
            <Text style={styles.sheetSub}>{question}</Text>

            <RecommendButton
              mediaId={reel.mediaId}
              title={reel.title}
              renderTrigger={(open) => (
                <Pressable onPress={open} style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}>
                  <Ionicons name="person-outline" size={22} color={colors.accent} />
                  <Text style={styles.optionText}>{t("reels.recommendFriend")}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              )}
            />

            <Text style={styles.groupsTitle}>{t("reels.sendGroups")}</Text>
            {groups === null && failed ? (
              <LoadError onRetry={retry} />
            ) : groups === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : groups.length === 0 ? (
              <Text style={styles.sheetSub}>{t("reels.noGroups")}</Text>
            ) : (
              groups.slice(0, 8).map((g) => (
                <Pressable
                  key={g.id}
                  onPress={() => sendToGroup(g)}
                  disabled={sending !== null}
                  style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons name="people-outline" size={22} color={colors.accent} />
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
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
