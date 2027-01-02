import type { UserSummary } from "@momenta/shared";
import { Link } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";

/** Kullanıcı satırı; dokununca profil sayfası. */
export function UserRow({
  user,
  right,
  note,
  detail,
  onOpen,
}: {
  user: UserSummary;
  right?: ReactNode;
  note?: string;
  /** Kullanıcı adının altında ayrı satır (ör. neden önerildiği). */
  detail?: string | null;
  /** Profili açılırken. */
  onOpen?: () => void;
}) {
  const name = user.displayName ?? user.username;
  // Sağdaki düğme bağlantının dışında: içinde kalırsa VoiceOver onu ayrı bir düğme olarak görmez.
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Link href={{ pathname: "/user/[username]", params: { username: user.username } }} asChild>
          <Pressable onPress={onOpen} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <View style={styles.person}>
              <PersonAvatar name={name} photoUrl={user.avatarUrl} size={44} />
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.username} numberOfLines={1}>
                  @{user.username}
                  {note ? ` · ${note}` : ""}
                </Text>
                {detail ? (
                  <Text style={styles.username} numberOfLines={1}>
                    {detail}
                  </Text>
                ) : null}
              </View>
            </View>
          </Pressable>
        </Link>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  username: { color: colors.textMuted, fontSize: 13 },
});
