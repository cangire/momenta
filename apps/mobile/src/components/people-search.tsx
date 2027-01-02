import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { FollowButton, useFollowStates } from "@/components/follow-button";
import { LoadError } from "@/components/load-error";
import { PeopleSuggestions } from "@/components/people-suggestions";
import { Pressable } from "@/components/pressable";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import {
  addRecentPerson,
  clearRecentPeople,
  getRecentPeople,
  type RecentPerson,
  removeRecentPerson,
} from "@/lib/recent-people";
import { logError } from "@/lib/report-error";
import { type FoundUser, getBlockedIds, searchUsers } from "@/lib/social";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";

/**
 * Arama kutusunun altı (kutu çağıranda): yazınca bulunan kişiler, takip düğmesiyle; boşken aramadan son açılan
 * profiller ve istenirse "Tanıyabileceğin kişiler".
 */
export function PeopleSearch({ query, suggest = true }: { query: string; suggest?: boolean }) {
  const { session } = useAuth();
  const myId = session?.user.id ?? null;
  const q = useDebounced(query.trim(), 300);
  const searching = q.length >= 2;
  const [found, setFound] = useState<{ q: string; list: FoundUser[] | null } | null>(null);
  const [recent, setRecent] = useState<RecentPerson[]>([]);
  const { states, toggle, reset } = useFollowStates();

  // Sayfaya dönünce de: profilde takip edildiyse düğme eski kalmasın. Eski sonuç o sırada ekranda durur.
  const load = useCallback(() => {
    if (!myId) return;
    let cancelled = false;
    if (q.length < 2)
      // Sonradan engellenen, son baktıklarında da durmasın.
      Promise.all([getRecentPeople(myId), getBlockedIds(myId)])
        .then(([list, blocked]) => !cancelled && setRecent(list.filter((p) => !blocked.has(p.id))))
        .catch((e) => logError(e, "peopleSearch.recent"));
    else
      searchUsers(q)
        .then((list) => {
          if (cancelled) return;
          reset();
          setFound({ q, list });
        })
        .catch((e) => {
          logError(e, "peopleSearch.load");
          if (!cancelled) setFound((f) => (f?.q === q && f.list ? f : { q, list: null }));
        });
    return () => {
      cancelled = true;
    };
  }, [myId, q, reset]);
  useFocusEffect(load);
  const retry = useCallback(() => {
    setFound(null);
    load();
  }, [load]);

  if (searching) {
    if (found?.q !== q) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
    if (!found.list) return <LoadError onRetry={retry} />;
    if (!found.list.length) return <Text style={styles.muted}>{t("findFriends.noResults")}</Text>;
    return (
      <View testID="people-results">
        {found.list.map((u) => {
          const state = states[u.id] ?? u.followState;
          return (
            <UserRow
              key={u.id}
              user={u}
              onOpen={() => myId && void addRecentPerson(myId, u)}
              right={<FollowButton state={state} onPress={() => toggle(u.id, state)} />}
            />
          );
        })}
      </View>
    );
  }

  return (
    <>
      {myId && recent.length ? (
        <View testID="recent-people">
          <View style={styles.head}>
            <Text style={styles.title}>{t("peopleSearch.recent")}</Text>
            <Pressable
              onPress={() => {
                setRecent([]);
                void clearRecentPeople(myId);
              }}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={styles.clear}>{t("peopleSearch.clear")}</Text>
            </Pressable>
          </View>
          {recent.map((p) => (
            <UserRow
              key={p.id}
              user={p}
              onOpen={() => void addRecentPerson(myId, p)}
              right={
                <Pressable
                  onPress={() => {
                    setRecent((list) => list.filter((x) => x.id !== p.id));
                    void removeRecentPerson(myId, p.id);
                  }}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={t("peopleSearch.remove", { name: p.displayName ?? p.username })}
                >
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </Pressable>
              }
            />
          ))}
        </View>
      ) : null}
      {suggest ? <PeopleSuggestions /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  spinner: { marginVertical: 24 },
  muted: { color: colors.textMuted, fontSize: 14, marginVertical: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  title: { color: colors.text, fontSize: 17, fontWeight: "800" },
  clear: { color: colors.accent, fontSize: 14, fontWeight: "700" },
});
