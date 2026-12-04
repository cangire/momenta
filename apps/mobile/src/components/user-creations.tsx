import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { CommunityTile, entryKey, mergeEntries, type CommunityEntry } from "@/components/community-tile";
import { colors } from "@/constants/colors";
import { getCreations } from "@/lib/community";
import { t } from "@/lib/i18n";
import { getMemes } from "@/lib/memes";

/**
 * Profilde "Sizden gelenler", iki ayrı bölüm: önce eserler (daha önemli, büyük kutucuk), sonra anlık / kesit /
 * GIF'ler. Boş bölüm görünmez.
 */
export function UserCreations({ userId, title }: { userId: string; title: string }) {
  const [data, setData] = useState<{ creations: CommunityEntry[]; memes: CommunityEntry[] } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getCreations({ userId }), getMemes({ userId })])
        .then(([cs, ms]) => !cancelled && setData({ creations: mergeEntries(cs, []), memes: mergeEntries([], ms) }))
        .catch(() => !cancelled && setData({ creations: [], memes: [] }));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (!data) return null;
  return (
    <>
      <Shelf title={title} entries={data.creations} tile={140} />
      <Shelf title={t("profile.moments")} entries={data.memes} tile={96} />
    </>
  );
}

function Shelf({ title, entries, tile }: { title: string; entries: CommunityEntry[]; tile: number }) {
  if (entries.length === 0) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.title}>
        {title} <Text style={styles.count}>{entries.length}</Text>
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {entries.map((e) => (
          <CommunityTile key={entryKey(e)} entry={e} width={tile} />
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
