import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { CommunityTile, entryKey, mergeEntries, type CommunityEntry } from "@/components/community-tile";
import { colors } from "@/constants/colors";
import { getCreations } from "@/lib/community";
import { getMemes } from "@/lib/memes";

const TILE = 104;

/** Profilde "Sizden gelenler": kişinin paylaştığı eserler ve GIF / memeler. Hiç yoksa görünmez. */
export function UserCreations({ userId, title }: { userId: string; title: string }) {
  const [entries, setEntries] = useState<CommunityEntry[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getCreations({ userId }), getMemes({ userId })])
        .then(([cs, ms]) => !cancelled && setEntries(mergeEntries(cs, ms)))
        .catch(() => !cancelled && setEntries([]));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (!entries || entries.length === 0) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.title}>
        {title} <Text style={styles.count}>{entries.length}</Text>
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {entries.map((e) => (
          <CommunityTile key={entryKey(e)} entry={e} width={TILE} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 24, gap: 10 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  row: { gap: 10 },
});
