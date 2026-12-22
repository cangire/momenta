import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import type { UserSummary } from "@momenta/shared";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { t } from "@/lib/i18n";
import { Button, ErrorText } from "@/components/form";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { existingRecommendations, listMutuals, sendRecommendations, type RecTarget } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

/** Detay sayfasında "Arkadaşına öner": takip ettiklerinden seç, not ekle, gönder. */
export function RecommendButton({
  mediaId,
  listId,
  title,
  label = t("recommendButton.label"),
  renderTrigger,
}: {
  mediaId?: string;
  listId?: string;
  title: string;
  label?: string;
  /** Varsayılan düğme yerine kendi tetikleyicin (ör. Reels'te simge). */
  renderTrigger?: (open: () => void) => ReactNode;
}) {
  const target: RecTarget = listId ? { listId } : { mediaId: mediaId! };
  const { session } = useAuth();
  const myId = session?.user.id;
  const [open, setOpen] = useState(false);
  const [friends, setFriends] = useState<UserSummary[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bu içerik için zaten sohbeti olan arkadaşlar: onlara yeniden göndermek yerine sohbete gidilir.
  const [existing, setExisting] = useState<Map<string, { id: string; byMe: boolean }>>(new Map());
  const router = useRouter();

  function openThread(id: string) {
    setOpen(false);
    // Modal kapanma animasyonu bitince geç (iOS'ta aksi hâlde gezinme yutulabiliyor).
    setTimeout(() => router.push({ pathname: "/recommendation/[id]", params: { id } }), 350);
  }

  async function show() {
    if (!myId) return;
    setOpen(true);
    setDone(null);
    setError(null);
    setPicked(new Set());
    setNote("");
    setFriends(null);
    // Öneri yalnızca karşılıklı takipleşilenlere gönderilebilir (yabancılardan spam olmasın).
    const [list, ex] = await Promise.all([
      listMutuals(myId).catch(() => []),
      existingRecommendations(myId, target).catch(() => new Map<string, { id: string; byMe: boolean }>()),
    ]);
    setExisting(ex);
    setFriends(list);
  }

  async function send() {
    if (!myId || picked.size === 0) return;
    setSending(true);
    setError(null);
    try {
      await sendRecommendations(myId, target, [...picked], note);
      setDone(t("recommendButton.sentTo", { count: picked.size }));
      setTimeout(() => setOpen(false), 900);
    } catch {
      setError(t("communityLib.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {renderTrigger ? (
        renderTrigger(show)
      ) : (
        <Pressable onPress={show} style={({ pressed }) => [styles.trigger, pressed && { opacity: 0.7 }]}>
          <Ionicons name="paper-plane-outline" size={16} color={colors.accent} />
          <Text style={styles.triggerText}>{label}</Text>
        </Pressable>
      )}

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {t("recommendButton.sheetTitle", { title })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
              onPress={() => setOpen(false)}
              hitSlop={8}
            >
              <Ionicons name="close" size={26} color={colors.textMuted} />
            </Pressable>
          </View>

          {friends === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : friends.length === 0 ? (
            <Text style={styles.empty}>{t("recommendButton.empty")}</Text>
          ) : (
            <FlatList
              {...listPerfClip}
              data={friends}
              keyExtractor={(f) => f.id}
              style={styles.list}
              renderItem={({ item }) => {
                const on = picked.has(item.id);
                const name = item.displayName ?? item.username;
                const thread = existing.get(item.id);
                if (thread) {
                  return (
                    <Pressable onPress={() => openThread(thread.id)} style={styles.friend}>
                      <PersonAvatar name={name} photoUrl={item.avatarUrl} size={40} />
                      <View style={styles.flex}>
                        <Text style={styles.name}>{name}</Text>
                        <Text style={styles.already}>
                          {thread.byMe ? t("recommendButton.youRecommended") : t("recommendButton.theyRecommended")}
                        </Text>
                      </View>
                      <View style={styles.goChat}>
                        <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.accent} />
                        <Text style={styles.goChatText}>{t("recommendButton.goToChat")}</Text>
                      </View>
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    onPress={() =>
                      setPicked((prev) => {
                        const next = new Set(prev);
                        if (next.has(item.id)) next.delete(item.id);
                        else next.add(item.id);
                        return next;
                      })
                    }
                    style={styles.friend}
                  >
                    <PersonAvatar name={name} photoUrl={item.avatarUrl} size={40} />
                    <View style={styles.flex}>
                      <Text style={styles.name}>{name}</Text>
                      <Text style={styles.username}>@{item.username}</Text>
                    </View>
                    <Ionicons
                      name={on ? "checkmark-circle" : "ellipse-outline"}
                      size={26}
                      color={on ? colors.accent : colors.textMuted}
                    />
                  </Pressable>
                );
              }}
            />
          )}

          {friends && friends.length > 0 ? (
            <View style={styles.footer}>
              <TextInput
                style={styles.note}
                placeholder={t("recommendButton.notePlaceholder")}
                placeholderTextColor={colors.textMuted}
                value={note}
                onChangeText={setNote}
                maxLength={280}
              />
              <ErrorText>{error}</ErrorText>
              {done ? <Text style={styles.done}>{done}</Text> : null}
              <Button
                title={
                  picked.size > 0
                    ? t("recommendButton.sendTo", { count: picked.size })
                    : t("recommendButton.pickPeople")
                }
                onPress={send}
                loading={sending}
              />
            </View>
          ) : null}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 },
  triggerText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12, padding: 20 },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 18, fontFamily: fonts.display },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", padding: 24 },
  list: { flex: 1, paddingHorizontal: 20 },
  friend: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  username: { color: colors.textMuted, fontSize: 13 },
  footer: { padding: 20, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  note: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    fontSize: 15,
    padding: 12,
  },
  done: { color: colors.ok, fontSize: 14, fontWeight: "700" },
  already: { color: colors.textMuted, fontSize: 13, fontStyle: "italic" },
  goChat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  goChatText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
});
