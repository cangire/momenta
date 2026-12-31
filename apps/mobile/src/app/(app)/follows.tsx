import type { UserSummary } from "@momenta/shared";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useConfirmMenu } from "@/components/confirm-menu";
import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fold } from "@/lib/fold";
import { t } from "@/lib/i18n";
import { listPerfClip } from "@/lib/list-perf";
import { logError } from "@/lib/report-error";
import { listFollowers, listFollowing, removeFollower, unfollow } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

type Tab = "followers" | "following";
const TABS: Tab[] = ["followers", "following"];

/** Kendi takipçilerin ve takip ettiklerin: ara, takipçiyi çıkar, takibi bırak. Yalnızca kendi listen gösterilir. */
export default function FollowsScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const [tab, setTab] = useState<Tab>(params.tab === "following" ? "following" : "followers");
  const [lists, setLists] = useState<Record<Tab, UserSummary[]> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const { ask, menu } = useConfirmMenu();
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      let cancelled = false;
      Promise.all([listFollowers(myId), listFollowing(myId)])
        .then(([followers, following]) => {
          if (cancelled) return;
          setLists({ followers, following });
          setFailed(false);
        })
        .catch((e) => {
          logError(e, "follows.load");
          if (!cancelled) setFailed(true);
        });
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [myId, attempt]),
  );

  const q = fold(query.trim());
  const shown = (lists?.[tab] ?? []).filter(
    (u) => fold(u.displayName ?? "").includes(q) || fold(u.username).includes(q),
  );

  function confirm(user: UserSummary) {
    if (!myId) return;
    const name = user.displayName ?? user.username;
    const from = tab;
    const remove = from === "followers";
    ask({
      label: t(remove ? "follows.removeLabel" : "follows.unfollowLabel"),
      icon: "person-remove-outline",
      warning: t(remove ? "follows.removeWarning" : "follows.unfollowWarning", { name }),
      confirm: t(remove ? "follows.removeLabel" : "follows.unfollowLabel"),
      failed: t("userScreen.actionFailed"),
      run: async () => {
        try {
          await (remove ? removeFollower(user.id) : unfollow(myId, user.id));
        } catch (e) {
          logError(e, remove ? "follows.remove" : "follows.unfollow");
          throw e;
        }
        setLists((l) => l && { ...l, [from]: l[from].filter((u) => u.id !== user.id) });
      },
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((k) => (
          <Pressable
            key={k}
            onPress={() => setTab(k)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === k }}
            style={[styles.tab, tab === k && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === k && styles.tabTextOn]}>
              {t(k === "followers" ? "follows.followers" : "follows.following")}
              {lists ? ` ${lists[k].length}` : ""}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("chatPicker.search")}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>
      {!lists && failed ? (
        <LoadError onRetry={retry} style={styles.loading} />
      ) : !lists ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <FlatList
          {...listPerfClip}
          data={shown}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          ListEmptyComponent={
            <Text style={styles.empty}>
              {t(q ? "chatPicker.noMatch" : tab === "followers" ? "follows.noFollowers" : "follows.noFollowing")}
            </Text>
          }
          renderItem={({ item }) => (
            <UserRow
              user={item}
              right={
                <Pressable
                  onPress={() => confirm(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t(tab === "followers" ? "follows.removeLabel" : "follows.unfollowLabel")}: ${item.displayName ?? item.username}`}
                  style={styles.button}
                  hitSlop={6}
                >
                  <Text style={styles.buttonText}>
                    {t(tab === "followers" ? "follows.remove" : "follows.unfollow")}
                  </Text>
                </Pressable>
              }
            />
          )}
        />
      )}
      {menu}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingTop: HEADER_SPACE + 10 },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  tabOn: { backgroundColor: colors.accentFill },
  tabText: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  loading: { marginTop: 32 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  empty: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 24 },
  button: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
