import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadError } from "@/components/load-error";
import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import type { ChatTarget } from "@/lib/chat-posts";
import { groupByPerson } from "@/lib/conversations";
import { fold } from "@/lib/fold";
import { getMyGroups } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { listPerfClip } from "@/lib/list-perf";
import { logError } from "@/lib/report-error";
import { getThreads, listMutuals } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

export interface ChatChoice extends ChatTarget {
  name: string;
  username?: string;
  avatarUrl: string | null;
  members?: number;
  /** Son hareket; henüz konuşulmadıysa boş. */
  at: string;
}

/** Yazabileceğin kişiler ve grupların: en son konuştukların önce, sonra ada göre karşılıklı takipleştiklerin. */
async function loadChoices(myId: string, withGroups: boolean): Promise<ChatChoice[]> {
  const parts = await Promise.allSettled([
    getThreads(myId),
    listMutuals(myId),
    withGroups ? getMyGroups() : Promise.resolve([]),
  ]);
  const failed = parts.filter((p) => p.status === "rejected");
  failed.forEach((p) => logError(p.reason, "chatPicker.load"));
  const [threads, mutuals, groups] = parts;
  const people = new Map<string, ChatChoice>();
  if (threads.status === "fulfilled") {
    for (const c of groupByPerson(threads.value)) {
      const { id, username, displayName, avatarUrl } = c.other;
      people.set(id, { kind: "person", id, name: displayName ?? username, username, avatarUrl, at: c.at });
    }
  }
  if (mutuals.status === "fulfilled") {
    for (const { id, username, displayName, avatarUrl } of mutuals.value) {
      if (!people.has(id))
        people.set(id, { kind: "person", id, name: displayName ?? username, username, avatarUrl, at: "" });
    }
  }
  const all = [...people.values()];
  if (groups.status === "fulfilled") {
    for (const g of groups.value) {
      all.push({
        kind: "group",
        id: g.id,
        name: g.name,
        avatarUrl: null,
        members: g.memberCount,
        at: g.lastMessage?.at ?? g.updatedAt,
      });
    }
  }
  // Yarım yüklenen liste gösterilir; hiçbir şey gelmediyse "kimse yok" gibi görünmesin.
  if (all.length === 0 && failed.length > 0) throw failed[0].reason;
  return all.sort((a, b) => b.at.localeCompare(a.at) || a.name.localeCompare(b.name));
}

/** Kişi (ve istenirse grup) seçme penceresi; ada ya da kullanıcı adına göre aranır. */
export function ChatPicker({
  title,
  withGroups = false,
  onPick,
  onClose,
  onNewGroup,
}: {
  title: string;
  withGroups?: boolean;
  /** Sürerken satırda bekleme simgesi döner. */
  onPick: (choice: ChatChoice) => Promise<void>;
  onClose: () => void;
  onNewGroup?: () => void;
}) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [choices, setChoices] = useState<ChatChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!myId) return;
    let active = true;
    loadChoices(myId, withGroups)
      .then((c) => active && setChoices(c))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [myId, withGroups, attempt]);

  const q = fold(query.trim());
  const shown = (choices ?? []).filter(
    (c) => fold(c.name).includes(q) || (!!c.username && fold(c.username).includes(q)),
  );

  async function pick(c: ChatChoice) {
    if (busy) return;
    setBusy(c.id);
    try {
      await onPick(c);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t(withGroups ? "inbox.search" : "chatPicker.search")}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
        <FlatList
          {...listPerfClip}
          data={shown}
          keyExtractor={(c) => `${c.kind}:${c.id}`}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          ListHeaderComponent={
            onNewGroup && !q ? (
              <Pressable onPress={onNewGroup} accessibilityRole="button" style={styles.row}>
                <View style={styles.icon}>
                  <Ionicons name="add" size={22} color={colors.accent} />
                </View>
                <Text style={[styles.name, styles.flex]}>{t("groupsList.newGroup")}</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            failed ? (
              <LoadError
                onRetry={() => {
                  setFailed(false);
                  setAttempt((n) => n + 1);
                }}
              />
            ) : choices === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>{t(q ? "chatPicker.noMatch" : "chatPicker.empty")}</Text>
            )
          }
          renderItem={({ item: c }) => (
            <Pressable
              onPress={() => pick(c)}
              disabled={busy !== null}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              {c.kind === "person" ? (
                <PersonAvatar name={c.name} photoUrl={c.avatarUrl} size={42} />
              ) : (
                <View style={styles.icon}>
                  <Ionicons name="people" size={20} color={colors.accent} />
                </View>
              )}
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {c.kind === "person" ? `@${c.username}` : t("groupsList.members", { count: c.members ?? 0 })}
                </Text>
              </View>
              {busy === c.id ? <ActivityIndicator color={colors.accent} /> : null}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  title: { flex: 1, color: colors.text, fontSize: 18, fontFamily: fonts.display },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  sub: { color: colors.textMuted, fontSize: 13 },
  spinner: { marginTop: 24 },
  empty: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 24 },
});
