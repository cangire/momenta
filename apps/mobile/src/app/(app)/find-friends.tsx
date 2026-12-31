import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, TextField } from "@/components/form";
import { PeopleSuggestions } from "@/components/people-suggestions";
import { Pressable } from "@/components/pressable";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { shareInvite } from "@/lib/invite";
import type { UserSummary } from "@momenta/shared";
import { searchUsers } from "@/lib/social";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";

/** İlk girişte önerilen takip sayısı. */
const FIRST_GOAL = 3;

/**
 * Arkadaş bul: yeni kullanıcı kimseyi takip etmediği için akışı boş kalıyordu. Üç yol tek ekranda: davet bağlantısı
 * (katılınca karşılıklı takip), kullanıcı adıyla arama, zevki benzeyen / etkin kişiler. Zevk seçiminden sonra bir kez
 * kendiliğinden açılır; Akış'tan da açılabilir.
 */
export default function FindFriendsScreen() {
  const { profile, session } = useAuth();
  const myId = session?.user.id ?? null;
  // Zevk seçiminin hemen ardından (ilk giriş): öneriler en üstte, takip ettikçe sayaç ilerler. Zorunlu değil.
  const first = useLocalSearchParams<{ first?: string }>().first === "1";
  const [followed, setFollowed] = useState(0);
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 300);
  const [found, setFound] = useState<{ q: string; list: UserSummary[] } | null>(null);

  useEffect(() => {
    if (!myId || q.length < 2) return;
    let cancelled = false;
    searchUsers(q, myId)
      .then((list) => !cancelled && setFound({ q, list }))
      .catch(() => !cancelled && setFound({ q, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [q, myId]);

  const searching = q.length >= 2;
  const results = found?.q === q ? found.list : null;

  function done() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={styles.lead}>{t("findFriends.lead")}</Text>
        {first ? <PeopleSuggestions onCount={setFollowed} /> : null}

        {profile?.username ? (
          <Pressable
            onPress={() => shareInvite(profile.username)}
            accessibilityRole="button"
            style={({ pressed }) => pressed && { opacity: 0.8 }}
          >
            <View style={styles.inviteCard}>
              <Ionicons name="paper-plane" size={22} color={colors.text} />
              <View style={styles.flex}>
                <Text style={styles.inviteTitle}>{t("findFriends.invite")}</Text>
                <Text style={styles.inviteSub}>{t("findFriends.inviteSub")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </View>
          </Pressable>
        ) : null}

        <Text style={styles.section}>{t("findFriends.search")}</Text>
        <TextField
          placeholder={t("feed.searchPlaceholder")}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        {searching ? (
          results === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : results.length === 0 ? (
            <Text style={styles.muted}>{t("findFriends.noResults")}</Text>
          ) : (
            <View testID="find-friends-results">
              {results.map((u) => (
                <UserRow key={u.id} user={u} />
              ))}
            </View>
          )
        ) : null}

        {first ? null : <PeopleSuggestions />}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          title={
            first && followed === 0
              ? t("taste.skip")
              : first && followed < FIRST_GOAL
                ? t("findFriends.progress", { count: followed, goal: FIRST_GOAL })
                : t("findFriends.done")
          }
          onPress={done}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 14, paddingBottom: 40 },
  lead: { color: colors.textMuted, fontSize: 15, lineHeight: 21 },
  inviteCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 14,
    backgroundColor: colors.accentFill,
  },
  flex: { flex: 1 },
  inviteTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  inviteSub: { color: colors.text, fontSize: 13, opacity: 0.9, marginTop: 2 },
  section: { color: colors.text, fontSize: 17, fontWeight: "800", marginTop: 8 },
  muted: { color: colors.textMuted, fontSize: 14 },
  spinner: { marginVertical: 12 },
  footer: { padding: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
