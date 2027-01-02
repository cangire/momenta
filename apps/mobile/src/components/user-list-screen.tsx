import type { UserSummary } from "@momenta/shared";
import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { useAuth } from "@/providers/auth-provider";

interface Props {
  load: (myId: string) => Promise<UserSummary[]>;
  hint: string;
  empty: string;
  action: string;
  /** Kişiyi listeden çıkarır; olmazsa satır geri gelir. */
  onAction: (myId: string, userId: string) => Promise<unknown>;
}

/** Ayarlar'daki kişi listeleri (sessize aldıklarım, engellediklerim): her satırda geri alma düğmesi. */
export function UserListScreen({ load, hint, empty, action, onAction }: Props) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [users, setUsers] = useState<UserSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      let cancelled = false;
      load(myId)
        .then((u) => {
          if (cancelled) return;
          setUsers(u);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [myId, attempt, load]),
  );

  async function remove(u: UserSummary) {
    if (!myId) return;
    setUsers((list) => list?.filter((x) => x.id !== u.id) ?? null);
    await onAction(myId, u.id).catch(() => setUsers((list) => (list ? [u, ...list] : list)));
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {!users && failed ? (
        <LoadError onRetry={retry} style={styles.loading} />
      ) : !users ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <FlatList
          {...listPerfClip}
          data={users}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={<Text style={styles.hint}>{hint}</Text>}
          ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>}
          renderItem={({ item }) => (
            <UserRow
              user={item}
              right={
                <Pressable onPress={() => remove(item)} style={styles.button} hitSlop={6} accessibilityRole="button">
                  <Text style={styles.buttonText}>{action}</Text>
                </Pressable>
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
  list: { paddingHorizontal: 16, paddingTop: HEADER_SPACE, paddingBottom: 32 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginVertical: 12 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 32 },
  button: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
