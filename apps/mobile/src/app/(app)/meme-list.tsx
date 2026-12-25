import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import type { Meme } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useEntryMenu } from "@/components/entry-menu";
import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { ScrollButton } from "@/components/scroll-button";
import { useScrollTop } from "@/lib/use-scroll-top";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { getMemes, getMemeScenes, MEME_WORDS, memeCountLabel, type MemeKind } from "@/lib/memes";
import { timeAgoTr } from "@/lib/reviews";

type Sort = "popular" | "new";

/** Bir içeriğin bütün memeleri: iki sütunlu ızgara, "Popüler" / "Yeni" sıralama; yenilerde aşağı indikçe yüklenir. */
export default function MemeListScreen() {
  const { list: scroll, toTop, far } = useScrollTop();
  // `scene`: yalnızca o sahneden (aynı kaynak kareden) yapılan memeler.
  const {
    mediaId,
    title,
    scene,
    kind: kindParam,
  } = useLocalSearchParams<{
    mediaId: string;
    title?: string;
    scene?: string;
    kind?: string;
  }>();
  const kind: MemeKind | undefined = kindParam === "clip" || kindParam === "still" ? kindParam : undefined;
  const w = MEME_WORDS[kind ?? "still"];
  const [scenes, setScenes] = useState<Map<string, string>>(new Map());
  const { width } = useWindowDimensions();
  const [sort, setSort] = useState<Sort>("popular");
  const [result, setResult] = useState<{ key: string; memes: Meme[]; done: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // Basılı tutma menüsünden değişiklik (silme vb.) olunca yeniden yükle.
  const [version, setVersion] = useState(0);
  const { open, menu } = useEntryMenu(() => setVersion((v) => v + 1));
  const key = `${mediaId}:${sort}:${kind ?? ""}:${version}`;
  const all = result?.key === key ? result.memes : null;
  const memes = all && scene ? all.filter((m) => (m.scene ?? scenes.get(m.id) ?? m.imageUrl) === scene) : all;
  const colW = (width - 20 * 2 - 10) / 2;

  useEffect(() => {
    let cancelled = false;
    // Sahne kayıtlıysa doğrudan ona göre (kendi videon gibi içeriğe bağlı olmayan memeler de gelsin).
    getMemes(
      scene && !scene.startsWith("http")
        ? { scene, popular: sort === "popular" }
        : { mediaId, popular: sort === "popular" },
    )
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
  }, [key, mediaId, sort, scene, kind]);

  async function more() {
    if (!memes || result?.done || loadingMore || sort !== "new") return;
    setLoadingMore(true);
    try {
      const next = await getMemes(
        scene && !scene.startsWith("http") ? { scene } : { mediaId, kind },
        memes[memes.length - 1]?.createdAt,
      );
      setResult({ key, memes: [...memes, ...next], done: next.length < 30 });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen
        options={{ headerTitle: scene ? t("memeList.sameScene") : title ? `${title} · ${w.many}` : w.many }}
      />
      <FlatList
        {...listPerfClip}
        {...scroll}
        data={memes ?? []}
        keyExtractor={(m) => m.id}
        // Aynı sahne: tek sütun, büyük kartlar; tümü: iki sütunlu ızgara. (Sütun sayısı değişince liste yeniden kurulur.)
        key={scene ? "scene" : "grid"}
        numColumns={scene ? 1 : 2}
        columnWrapperStyle={scene ? undefined : styles.columns}
        contentContainerStyle={styles.list}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <>
            {scene?.startsWith("http") ? (
              // Kaynak kare: bu memeler hangi sahneden yapıldı.
              <View style={styles.sceneHead}>
                <Image source={scene} style={styles.sceneImage} contentFit="cover" />
                <View style={styles.sceneShade} />
                <View style={styles.sceneText}>
                  <Text style={styles.sceneTitle}>
                    {t("memeList.fromScene", { label: memeCountLabel(kind ?? "still", memes?.length ?? 0) })}
                  </Text>
                  {title ? <Text style={styles.sceneSub}>{title}</Text> : null}
                </View>
              </View>
            ) : null}
            <View style={styles.header}>
              <View style={styles.tabs}>
                {(["popular", "new"] as const).map((s) => (
                  <Pressable key={s} onPress={() => setSort(s)} style={[styles.tab, sort === s && styles.tabOn]}>
                    <Text style={[styles.tabText, sort === s && styles.tabTextOn]}>
                      {s === "popular" ? t("memeList.popular") : t("memeList.new")}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Link
                href={{
                  pathname: "/meme-new",
                  // Aynı sahnedeysen editör o kareyle açılsın.
                  params: {
                    mediaId,
                    title,
                    ...(scene?.startsWith("http") ? { image: scene } : {}),
                    ...(kind === "clip" ? { mode: "dub" } : {}),
                  },
                }}
                asChild
              >
                <Pressable style={styles.make} hitSlop={6}>
                  <Ionicons name="color-wand-outline" size={16} color={colors.text} />
                  <Text style={styles.makeText}>{t("memeList.make", { item: w.one })}</Text>
                </Pressable>
              </Link>
            </View>
          </>
        }
        ListEmptyComponent={
          memes === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>{t("memeList.empty", { items: w.lowerMany })}</Text>
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : undefined
        }
        renderItem={({ item: m }) =>
          scene ? (
            // Aynı sahne: her meme ayrı, ferah bir kart (tam genişlik, gerçek oranı, yapan ve beğeni).
            <Link href={{ pathname: "/meme/[id]", params: { id: m.id } }} asChild>
              <Pressable
                style={({ pressed }) => pressed && { opacity: 0.85 }}
                onLongPress={() => open({ kind: "meme", m, single: true })}
                delayLongPress={350}
              >
                <View style={styles.card}>
                  <View style={styles.cardHead}>
                    <PersonAvatar name={m.user.displayName ?? m.user.username} photoUrl={m.user.avatarUrl} size={28} />
                    <Text style={styles.cardUser} numberOfLines={1}>
                      {m.user.displayName ?? m.user.username}
                    </Text>
                    <Text style={styles.cardTime}>{timeAgoTr(m.createdAt)}</Text>
                  </View>
                  <MemeView meme={m} spoiler={m.hasSpoiler} radius={12} voice="badge" />
                  <View style={styles.cardFoot}>
                    <Ionicons
                      name={m.likedByMe ? "heart" : "heart-outline"}
                      size={16}
                      color={m.likedByMe ? colors.danger : colors.textMuted}
                    />
                    <Text style={styles.metaText}>{m.likeCount}</Text>
                    <Ionicons name="chatbubble-outline" size={15} color={colors.textMuted} style={styles.gap} />
                    <Text style={styles.metaText}>{m.commentCount}</Text>
                  </View>
                </View>
              </Pressable>
            </Link>
          ) : (
            // Link asChild + Pressable stil işlevi dış genişliği uygulamıyor: genişlik dıştaki View'da.
            <View style={{ width: colW }}>
              <Link href={{ pathname: "/meme/[id]", params: { id: m.id } }} asChild>
                <Pressable
                  style={({ pressed }) => pressed && { opacity: 0.7 }}
                  onLongPress={() => open({ kind: "meme", m, single: true })}
                  delayLongPress={350}
                >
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
            </View>
          )
        }
      />
      {menu}
      <ScrollButton to="up" visible={far} onPress={() => toTop()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 30, gap: 14 },
  columns: { gap: 10 },
  sceneHead: { height: 150, borderRadius: 16, overflow: "hidden", marginBottom: 14, backgroundColor: colors.surface },
  sceneImage: { ...StyleSheet.absoluteFill },
  sceneShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sceneText: { position: "absolute", left: 14, right: 14, bottom: 12, gap: 2 },
  sceneTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  sceneSub: { color: "rgba(255,255,255,0.8)", fontSize: 13, fontWeight: "600" },
  card: { gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.surface, marginBottom: 6 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardUser: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  cardTime: { color: colors.textMuted, fontSize: 12 },
  cardFoot: { flexDirection: "row", alignItems: "center", gap: 5 },
  gap: { marginLeft: 10 },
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
    backgroundColor: colors.accentFill,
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
