import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { CommunityTile, entryKey, mergeEntries, type CommunityEntry } from "@/components/community-tile";
import { colors } from "@/constants/colors";
import { getCreations, getPinnedCreation } from "@/lib/community";
import { t } from "@/lib/i18n";
import { getMemes } from "@/lib/memes";

/**
 * Profilde "Sizden gelenler", iki ayrı bölüm: önce eserler (daha önemli, büyük kutucuk), sonra anlık / kesit /
 * GIF'ler. Boş bölüm görünmez.
 */
export function UserCreations({ userId, title }: { userId: string; title: string }) {
  const [data, setData] = useState<{
    creations: CommunityEntry[];
    memes: CommunityEntry[];
    pinned: string | null;
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getCreations({ userId }), getMemes({ userId }), getPinnedCreation(userId).catch(() => null)])
        .then(([cs, ms, pinned]) => {
          if (cancelled) return;
          // Sabitlenen eser şeridin başında.
          const creations = mergeEntries(cs, []).sort(
            (a, b) => Number(isPinned(b, pinned)) - Number(isPinned(a, pinned)),
          );
          setData({ creations, memes: mergeEntries([], ms), pinned });
        })
        .catch(() => !cancelled && setData({ creations: [], memes: [], pinned: null }));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (!data) return null;
  return (
    <>
      <Shelf title={title} entries={data.creations} tile={140} pinned={data.pinned} />
      <Shelf title={t("profile.moments")} entries={data.memes} tile={96} pinned={null} />
    </>
  );
}

const isPinned = (e: CommunityEntry, pinned: string | null) => !!pinned && e.kind === "creation" && e.c.id === pinned;

function Shelf({
  title,
  entries,
  tile,
  pinned,
}: {
  title: string;
  entries: CommunityEntry[];
  tile: number;
  pinned: string | null;
}) {
  if (entries.length === 0) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.title}>
        {title} <Text style={styles.count}>{entries.length}</Text>
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {entries.map((e) =>
          isPinned(e, pinned) ? (
            <View key={entryKey(e)} style={styles.featured}>
              <View style={styles.pinLabel}>
                <Ionicons name="pin" size={12} color={colors.accent} />
                <Text style={styles.pinText}>{t("profile.pinned")}</Text>
              </View>
              <CommunityTile entry={e} width={Math.round(tile * 1.35)} />
            </View>
          ) : (
            <CommunityTile key={entryKey(e)} entry={e} width={tile} />
          ),
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 24, gap: 10 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  row: { gap: 10, alignItems: "flex-end" },
  featured: { gap: 4 },
  pinLabel: { flexDirection: "row", alignItems: "center", gap: 4 },
  pinText: { color: colors.accent, fontSize: 12, fontWeight: "800" },
});
