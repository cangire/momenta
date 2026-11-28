import Ionicons from "@expo/vector-icons/Ionicons";
import type { Meme } from "@momenta/shared";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { getMemes, getMemeScenes } from "@/lib/memes";

type Sort = "popular" | "new";

/** Bir içeriğin bütün memeleri: iki sütunlu ızgara, "Popüler" / "Yeni" sıralama; yenilerde aşağı indikçe yüklenir. */
export default function MemeListScreen() {
  // `scene`: yalnızca o sahneden (aynı kaynak kareden) yapılan memeler.
  const { mediaId, title, scene } = useLocalSearchParams<{ mediaId: string; title?: string; scene?: string }>();
  const [scenes, setScenes] = useState<Map<string, string>>(new Map());
  const { width } = useWindowDimensions();
  const [sort, setSort] = useState<Sort>("popular");
  const [result, setResult] = useState<{ key: string; memes: Meme[]; done: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = `${mediaId}:${sort}`;
  const all = result?.key === key ? result.memes : null;
  const memes = all && scene ? all.filter((m) => (scenes.get(m.id) ?? m.imageUrl) === scene) : all;
  const colW = (width - 20 * 2 - 10) / 2;

  useEffect(() => {
    let cancelled = false;
    getMemes({ mediaId, popular: sort === "popular" })
      .then(async (list) => {
        const sc = scene ? await getMemeScenes(list.map((m) => m.id)).catch(() => new Map<string, string>()) : null;
        if (cancelled) return;
        if (sc) setScenes(sc);
        setResult({ key, memes: list, done: list.length < 30 || sort === "popular" });
      })
      .catch(() => !cancelled && setResult({ key, memes: [], done: true }));
    return () => {
      cancelled = true;
    };
  }, [key, mediaId, sort, scene]);

  async function more() {
    if (!memes || result?.done || loadingMore || sort !== "new") return;
    setLoadingMore(true);
    try {
      const next = await getMemes({ mediaId }, memes[memes.length - 1]?.createdAt);
      setResult({ key, memes: [...memes, ...next], done: next.length < 30 });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen options={{ headerTitle: scene ? "Aynı sahne" : title ? `${title} · Memeler` : "Memeler" }} />
      <FlatList
        data={memes ?? []}
        keyExtractor={(m) => m.id}
        numColumns={2}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={styles.list}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.tabs}>
              {(["popular", "new"] as const).map((s) => (
                <Pressable key={s} onPress={() => setSort(s)} style={[styles.tab, sort === s && styles.tabOn]}>
                  <Text style={[styles.tabText, sort === s && styles.tabTextOn]}>
                    {s === "popular" ? "Popüler" : "Yeni"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Link href={{ pathname: "/meme-new", params: { mediaId, title } }} asChild>
              <Pressable style={styles.make} hitSlop={6}>
                <Ionicons name="color-wand-outline" size={16} color={colors.text} />
                <Text style={styles.makeText}>Meme yap</Text>
              </Pressable>
            </Link>
          </View>
        }
        ListEmptyComponent={
          memes === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Henüz meme yok.</Text>
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : undefined
        }
        renderItem={({ item: m }) => (
          <Link href={{ pathname: "/meme/[id]", params: { id: m.id } }} asChild>
            <Pressable style={({ pressed }) => [{ width: colW }, pressed && { opacity: 0.7 }]}>
              <View>
                <MemeView meme={{ ...m, aspect: 1 }} spoiler={m.hasSpoiler} radius={10} voice="badge" />
                <View style={styles.meta}>
                  <Ionicons name="heart" size={12} color={colors.textMuted} />
                  <Text style={styles.metaText}>{m.likeCount}</Text>
                  <Text style={styles.metaText} numberOfLines={1}>
                    · {m.user.displayName ?? m.user.username}
                  </Text>
                </View>
              </View>
            </Pressable>
          </Link>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20, paddingTop: 100, paddingBottom: 30, gap: 14 },
  columns: { gap: 10 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.text },
  tabText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  tabTextOn: { color: colors.bg },
  make: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  makeText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  metaText: { color: colors.textMuted, fontSize: 12, flexShrink: 1 },
  spinner: { marginTop: 40 },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: "center", marginTop: 40 },
});
