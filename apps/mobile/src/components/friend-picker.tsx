import Ionicons from "@expo/vector-icons/Ionicons";
import type { UserSummary } from "@momenta/shared";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";

/** Çoklu seçimli arkadaş listesi (grup kurma / üye ekleme). */
export function FriendPicker({
  friends,
  picked,
  onToggle,
  disabledIds,
  header,
}: {
  friends: UserSummary[];
  picked: Set<string>;
  onToggle: (id: string) => void;
  disabledIds?: Set<string>;
  header?: React.ReactElement;
}) {
  return (
    <FlatList
      data={friends}
      keyExtractor={(f) => f.id}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        <Text style={styles.empty}>
          Yalnızca karşılıklı takipleştiğin arkadaşlarını ekleyebilirsin. Akış sekmesinden arkadaşlarını bul ve takip
          et.
        </Text>
      }
      renderItem={({ item }) => {
        const disabled = disabledIds?.has(item.id);
        const on = picked.has(item.id);
        const name = item.displayName ?? item.username;
        return (
          <Pressable onPress={() => !disabled && onToggle(item.id)} style={[styles.row, disabled && styles.dim]}>
            <PersonAvatar name={name} photoUrl={item.avatarUrl} size={40} />
            <View style={styles.flex}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.username}>{disabled ? "Zaten grupta" : `@${item.username}`}</Text>
            </View>
            {disabled ? null : (
              <Ionicons
                name={on ? "checkmark-circle" : "ellipse-outline"}
                size={26}
                color={on ? colors.accent : colors.textMuted}
              />
            )}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingBottom: 20 },
  empty: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: "center", padding: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  dim: { opacity: 0.45 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  username: { color: colors.textMuted, fontSize: 13 },
});
