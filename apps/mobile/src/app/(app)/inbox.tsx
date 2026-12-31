import Ionicons from "@expo/vector-icons/Ionicons";
import type { RecommendationThread } from "@momenta/shared";
import { LoadError } from "@/components/load-error";
import { logError } from "@/lib/report-error";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { t } from "@/lib/i18n";
import { useConfirmMenu } from "@/components/confirm-menu";
import { ConversationRow } from "@/components/conversation-row";
import { GroupsList } from "@/components/groups-list";
import { InboxResults } from "@/components/inbox-results";
import { NewChatSheet } from "@/components/new-chat-sheet";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { groupByPerson, type Conversation } from "@/lib/conversations";
import { fold } from "@/lib/fold";
import { getMyGroups, removeMember, type GroupSummary } from "@/lib/groups";
import { clearConversation, getThreads } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";

type Tab = "people" | "groups";

/** Arama kutusu bu kadar sohbetten (kişi + grup) sonra çıkar; azken yer kaplamasın. */
const SEARCH_FROM = 8;

/** Mesajlar: kişi başına tek sohbet (gelen ve gönderilen öneriler birlikte) ve grup sohbetleri; arama ikisinde birden. */
export default function InboxScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const { refresh: refreshUnread } = useUnread();
  const [threads, setThreads] = useState<RecommendationThread[] | null>(null);
  const { tab: initialTab } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(initialTab === "groups" ? "groups" : "people");
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [groupsFailed, setGroupsFailed] = useState(false);
  const [peopleFailed, setPeopleFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setGroupsFailed(false);
    setPeopleFailed(false);
    setAttempt((n) => n + 1);
  };
  const [query, setQuery] = useState("");
  const [starting, setStarting] = useState(false);
  const { open: openMenu, menu } = useConfirmMenu();

  // Sohbetten dönünce okunmamışlar güncellensin.
  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      let cancelled = false;
      getMyGroups()
        .then((g) => {
          if (cancelled) return;
          setGroups(g);
          setGroupsFailed(false);
        })
        .catch(() => !cancelled && setGroupsFailed(true));
      getThreads(myId)
        .then((t) => {
          if (cancelled) return;
          setThreads(t);
          setPeopleFailed(false);
          refreshUnread();
        })
        .catch((e) => {
          if (cancelled) return;
          setPeopleFailed(true);
          logError(e, "inbox.threads");
        });
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [myId, refreshUnread, attempt]),
  );

  const people = groupByPerson(threads ?? []);
  const canSearch = people.length + (groups?.length ?? 0) >= SEARCH_FROM;
  const q = canSearch ? fold(query.trim()) : "";
  const matches = (...names: (string | null | undefined)[]) => !q || names.some((n) => n && fold(n).includes(q));
  const shownPeople = people.filter((c) => matches(c.other.displayName, c.other.username));
  const shownGroups = (groups ?? []).filter((g) => matches(g.name, g.media?.title, g.list?.title));
  const unread = (tb: Tab) => (tb === "groups" ? (groups ?? []) : people).reduce((n, x) => n + x.unread, 0);

  const askClear = (c: Conversation) =>
    openMenu(c.other.displayName ?? c.other.username, {
      label: t("chatDelete.conversation"),
      icon: "trash-outline",
      warning: t("chatDelete.conversationWarning"),
      confirm: t("chatDelete.confirm"),
      failed: t("chatDelete.failed"),
      run: async () => {
        await clearConversation(c.other.id);
        setThreads((prev) => (prev ?? []).filter((x) => x.other.id !== c.other.id));
        refreshUnread();
      },
    });
  const askLeave = (g: GroupSummary) =>
    openMenu(g.name, {
      label: t("groupInfo.leave"),
      icon: "exit-outline",
      warning: t("groupInfo.leaveWarning"),
      confirm: t("groupInfo.confirmLeave"),
      failed: t("groupInfo.leaveFailed"),
      run: async () => {
        if (!myId) return;
        await removeMember(g.id, myId);
        setGroups((prev) => (prev ?? []).filter((x) => x.id !== g.id));
        refreshUnread();
      },
    });

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {canSearch ? (
        <View style={styles.search}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("inbox.search")}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
          />
          {query ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.a11y.clear")}
              onPress={() => setQuery("")}
              hitSlop={10}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Ararken sekme yok: kişiler ve gruplar tek listede. */}
      {q ? null : (
        <View style={styles.tabs}>
          {(["people", "groups"] as Tab[]).map((tb) => (
            <Pressable key={tb} onPress={() => setTab(tb)} style={[styles.tab, tab === tb && styles.tabOn]}>
              <Text style={[styles.tabText, tab === tb && styles.tabTextOn]}>
                {tb === "people" ? t("inbox.people") : t("inbox.groups")}
                {unread(tb) > 0 ? ` · ${unread(tb)}` : ""}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {q ? (
        <InboxResults
          people={shownPeople}
          groups={shownGroups}
          loading={(threads === null && !peopleFailed) || (groups === null && !groupsFailed)}
          failed={(threads === null && peopleFailed) || (groups === null && groupsFailed)}
          onRetry={retry}
          onPersonLongPress={askClear}
          onGroupLongPress={askLeave}
        />
      ) : tab === "groups" ? (
        groups === null && groupsFailed ? (
          <LoadError onRetry={retry} style={styles.spinner} />
        ) : groups === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : (
          <GroupsList groups={groups} onLongPress={askLeave} />
        )
      ) : (
        <FlatList
          {...listPerfClip}
          data={people}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          keyExtractor={(c) => c.other.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListHeaderComponent={
            <Pressable onPress={() => setStarting(true)} accessibilityRole="button" style={styles.newRow}>
              <Ionicons name="add-circle" size={22} color={colors.accent} />
              <Text style={styles.newText}>{t("inbox.newMessage")}</Text>
            </Pressable>
          }
          ListEmptyComponent={
            threads === null && peopleFailed ? (
              <LoadError onRetry={retry} style={styles.spinner} />
            ) : threads === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>{t("inbox.empty")}</Text>
            )
          }
          renderItem={({ item }) => <ConversationRow conversation={item} onLongPress={() => askClear(item)} />}
        />
      )}
      {menu}
      {starting ? <NewChatSheet onClose={() => setStarting(false)} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingTop: HEADER_SPACE },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 20, marginBottom: 8 },
  tab: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  tabOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  tabText: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  newRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  newText: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
  error: { color: colors.danger, fontSize: 14, textAlign: "center", marginTop: 30 },
  separator: { height: 1, backgroundColor: colors.border },
});
