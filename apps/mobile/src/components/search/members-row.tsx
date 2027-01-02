import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fold } from "@/lib/fold";
import { t } from "@/lib/i18n";
import { addRecentPerson } from "@/lib/recent-people";
import { logError } from "@/lib/report-error";
import { type FoundUser, searchUsers } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

const MAX = 3;

/** Yazılan, kullanıcı adının ya da adındaki bir kelimenin başı mı: eser ararken ilgisiz kişi çıkmasın. */
export function isNameStart(query: string, user: Pick<FoundUser, "username" | "displayName">): boolean {
  const q = fold(query.replace(/@/g, "").trim());
  return user.username.startsWith(q.replace(/\s+/g, "")) || ` ${fold(user.displayName ?? "")}`.includes(` ${q}`);
}

/** Ana aramada adı tutan kullanıcılar; 3 harften sonra. Alınamazsa eser araması etkilenmez. */
export function useMembers(query: string): FoundUser[] {
  const [found, setFound] = useState<{ query: string; list: FoundUser[] } | null>(null);
  useEffect(() => {
    if (query.length < 3) return;
    let cancelled = false;
    searchUsers(query)
      .then((list) => {
        if (cancelled) return;
        const close = list.filter((u) => u.followState !== "blocked" && isNameStart(query, u));
        setFound({ query, list: close.slice(0, MAX) });
      })
      .catch((e) => logError(e, "search.members"));
    return () => {
      cancelled = true;
    };
  }, [query]);
  return found?.query === query ? found.list : [];
}

/** "Momenta'dakiler": yatay, tek satır; sonuçları aşağı itmesin. */
export function MembersRow({ members }: { members: FoundUser[] }) {
  const { session } = useAuth();
  const myId = session?.user.id;
  if (!members.length) return null;
  return (
    <View style={styles.container} testID="search-members">
      <Text style={styles.title}>{t("peopleSearch.members")}</Text>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.row}
      >
        {members.map((u) => (
          <Link key={u.id} href={{ pathname: "/user/[username]", params: { username: u.username } }} asChild>
            <Pressable
              onPress={() => myId && void addRecentPerson(myId, u)}
              style={({ pressed }) => pressed && { opacity: 0.6 }}
            >
              <View style={styles.card}>
                <PersonAvatar name={u.displayName ?? u.username} photoUrl={u.avatarUrl} size={36} />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {u.displayName ?? u.username}
                  </Text>
                  <Text style={styles.username} numberOfLines={1}>
                    @{u.username}
                  </Text>
                </View>
              </View>
            </Pressable>
          </Link>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 16, gap: 8 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  row: { gap: 10 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  info: { maxWidth: 150 },
  name: { color: colors.text, fontSize: 14, fontWeight: "700" },
  username: { color: colors.textMuted, fontSize: 12 },
});
