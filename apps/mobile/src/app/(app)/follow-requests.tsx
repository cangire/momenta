import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { listPerfClip } from "@/lib/list-perf";
import { showError } from "@/lib/report-error";
import { listFollowRequests, respondFollowRequest, type FollowRequest } from "@/lib/social";

/** Gizli hesaba gelen takip istekleri: kabul et ya da reddet (karşı taraf reddedildiğini bilmez). */
export default function FollowRequestsScreen() {
  const [requests, setRequests] = useState<FollowRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listFollowRequests()
        .then((r) => {
          if (cancelled) return;
          setRequests(r);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [attempt]),
  );

  async function respond(r: FollowRequest, accept: boolean) {
    tap();
    setRequests((list) => list?.filter((x) => x.user.id !== r.user.id) ?? null);
    try {
      await respondFollowRequest(r.user.id, accept);
    } catch (e) {
      setRequests((list) => (list ? [r, ...list] : list));
      showError(e, "followRequests.respond");
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {!requests && failed ? (
        <LoadError onRetry={retry} style={styles.loading} />
      ) : !requests ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <FlatList
          {...listPerfClip}
          data={requests}
          keyExtractor={(r) => r.user.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={<Text style={styles.hint}>{t("followRequests.hint")}</Text>}
          ListEmptyComponent={<Text style={styles.empty}>{t("followRequests.empty")}</Text>}
          renderItem={({ item }) => (
            <UserRow
              user={item.user}
              right={
                <View style={styles.buttons}>
                  <Pressable onPress={() => respond(item, true)} style={[styles.button, styles.accept]} hitSlop={4}>
                    <Text style={styles.buttonText}>{t("followRequests.accept")}</Text>
                  </Pressable>
                  <Pressable onPress={() => respond(item, false)} style={styles.button} hitSlop={4}>
                    <Text style={styles.buttonText}>{t("followRequests.decline")}</Text>
                  </Pressable>
                </View>
              }
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  loading: { marginTop: 140 },
  list: { padding: 16, paddingTop: HEADER_SPACE + 10, gap: 4 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginBottom: 8 },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: "center", marginTop: 24 },
  buttons: { flexDirection: "row", gap: 6 },
  button: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  accept: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
