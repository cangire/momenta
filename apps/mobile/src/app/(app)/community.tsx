import Ionicons from "@expo/vector-icons/Ionicons";
import { CREATION_KIND_LABELS_TR, type Creation, type CreationKind, type Meme } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { formatTrDate, getCreations, isUpcoming } from "@/lib/community";
import { getMemes } from "@/lib/memes";
import { timeAgoTr } from "@/lib/reviews";

type Filter = "all" | "memes" | CreationKind;
type Entry = { kind: "creation"; at: string; c: Creation } | { kind: "meme"; at: string; m: Meme };

const FILTERS: [Filter, string][] = [
  ["all", "Tümü"],
  ["memes", "GIF & meme"],
  ["article", "Makale"],
  ["film", "Kısa film"],
  ["series", "Dizi"],
  ["animation", "Animasyon"],
  ["game", "Oyun"],
  ["music", "Müzik"],
];

const KIND_ICON: Record<CreationKind, keyof typeof Ionicons.glyphMap> = {
  article: "document-text-outline",
  film: "film-outline",
  series: "tv-outline",
  animation: "color-palette-outline",
  game: "game-controller-outline",
  music: "musical-notes-outline",
};

/**
 * Sizden gelenler: kullanıcıların kendi yaptıkları (makale, kısa film, dizi, animasyon, bağımsız oyun) ve
 * GIF / memeler. Altlarında yorum ve eleştiri; "Paylaş" ile yenisi.
 */
export default function CommunityScreen() {
  const [filter, setFilter] = useState<Filter>("all");
  const [loaded, setLoaded] = useState<{ filter: Filter; entries: Entry[] } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const entries = loaded?.filter === filter ? loaded.entries : null;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const wantMemes = filter === "all" || filter === "memes";
      const wantCreations = filter !== "memes";
      Promise.all([
        wantCreations ? getCreations(filter === "all" ? {} : { kind: filter as CreationKind }) : Promise.resolve([]),
        wantMemes ? getMemes({}) : Promise.resolve([]),
      ])
        .then(([cs, ms]) => {
          if (cancelled) return;
          const list: Entry[] = [
            ...cs.map((c): Entry => ({ kind: "creation", at: c.createdAt, c })),
            ...ms.map((m): Entry => ({ kind: "meme", at: m.createdAt, m })),
          ].sort((a, b) => b.at.localeCompare(a.at));
          setLoaded({ filter, entries: list });
        })
        .catch(() => !cancelled && setLoaded({ filter, entries: [] }));
      return () => {
        cancelled = true;
      };
    }, [filter]),
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={entries ?? []}
        keyExtractor={(e) => (e.kind === "creation" ? `c-${e.c.id}` : `m-${e.m.id}`)}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View>
            <Text style={styles.lead}>
              Kendi yaptığın makale, kısa film, dizi, animasyon, bağımsız oyun, müzik ya da GIF / memeyi paylaş; yorum ve
              eleştirilerle geliştir.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {FILTERS.map(([key, label]) => (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  style={[styles.chip, filter === key && styles.chipOn]}
                >
                  <Text style={[styles.chipText, filter === key && styles.chipTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          entries === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Burada henüz bir şey yok. İlk paylaşan sen ol!</Text>
          )
        }
        renderItem={({ item }) => (item.kind === "creation" ? <CreationCard c={item.c} /> : <MemeCard m={item.m} />)}
      />

      <Pressable style={styles.fab} onPress={() => setChoosing(true)}>
        <Ionicons name="add" size={22} color={colors.text} />
        <Text style={styles.fabText}>Paylaş</Text>
      </Pressable>

      <Modal visible={choosing} transparent animationType="fade" onRequestClose={() => setChoosing(false)}>
        <Pressable style={styles.backdrop} onPress={() => setChoosing(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Ne paylaşacaksın?</Text>
            <Pressable
              style={styles.option}
              onPress={() => {
                setChoosing(false);
                router.push("/meme-new");
              }}
            >
              <Ionicons name="happy-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.optionTitle}>GIF / meme</Text>
                <Text style={styles.optionSub}>Galeriden resim ya da GIF, üstüne yazı</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.option}
              onPress={() => {
                setChoosing(false);
                router.push("/creation-new");
              }}
            >
              <Ionicons name="sparkles-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.optionTitle}>Kendi eserim</Text>
                <Text style={styles.optionSub}>Makale, kısa film, dizi, animasyon, bağımsız oyun, müzik</Text>
              </View>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Byline({ user, at }: { user: Creation["user"]; at: string }) {
  const name = user.displayName ?? user.username;
  return (
    <View style={styles.byline}>
      <PersonAvatar name={name} photoUrl={user.avatarUrl} size={26} />
      <Text style={styles.bylineName} numberOfLines={1}>
        {name}
      </Text>
      <Text style={styles.time}>{timeAgoTr(at)}</Text>
    </View>
  );
}

function Counts({ likes, comments, critiques }: { likes: number; comments: number; critiques?: number }) {
  return (
    <View style={styles.counts}>
      <Ionicons name="heart-outline" size={14} color={colors.textMuted} />
      <Text style={styles.countText}>{likes}</Text>
      <Ionicons name="chatbubble-outline" size={14} color={colors.textMuted} />
      <Text style={styles.countText}>{comments}</Text>
      {critiques ? (
        <>
          <Ionicons name="construct-outline" size={14} color="#FBBF24" />
          <Text style={styles.countText}>{critiques} eleştiri</Text>
        </>
      ) : null}
    </View>
  );
}

function CreationCard({ c }: { c: Creation }) {
  return (
    <Link href={{ pathname: "/creation/[id]", params: { id: c.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
        <View style={styles.card}>
          <Byline user={c.user} at={c.createdAt} />
          {c.coverUrl ? (
            <Image source={c.coverUrl} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
          ) : null}
          <View style={styles.kindRow}>
            <Ionicons name={KIND_ICON[c.kind]} size={14} color={colors.accent} />
            <Text style={styles.kind}>{CREATION_KIND_LABELS_TR[c.kind]}</Text>
            {isUpcoming(c.releaseDate) ? (
              <Text style={styles.soon}> · Çıkış: {formatTrDate(c.releaseDate!)}</Text>
            ) : null}
          </View>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {c.title}
          </Text>
          <Text style={styles.desc} numberOfLines={3}>
            {c.description}
          </Text>
          <Counts likes={c.likeCount} comments={c.commentCount} critiques={c.critiqueCount} />
        </View>
      </Pressable>
    </Link>
  );
}

function MemeCard({ m }: { m: Meme }) {
  return (
    <Link href={{ pathname: "/meme/[id]", params: { id: m.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
        <View style={styles.card}>
          <Byline user={m.user} at={m.createdAt} />
          <MemeView meme={{ ...m, aspect: Math.max(m.aspect, 0.8) }} spoiler={m.hasSpoiler} />
          {m.media ? (
            <Text style={styles.desc} numberOfLines={1}>
              {m.media.title}
            </Text>
          ) : null}
          <Counts likes={m.likeCount} comments={m.commentCount} />
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: 100, paddingBottom: 100, gap: 12 },
  lead: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  chips: { gap: 8, paddingVertical: 14 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 30 },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 8 },
  byline: { flexDirection: "row", alignItems: "center", gap: 8 },
  bylineName: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  time: { color: colors.textMuted, fontSize: 12 },
  cover: { width: "100%", aspectRatio: 16 / 9, borderRadius: 10, backgroundColor: colors.border },
  kindRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  kind: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  soon: { color: colors.text, fontSize: 12, fontWeight: "700" },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  desc: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  counts: { flexDirection: "row", alignItems: "center", gap: 5 },
  countText: { color: colors.textMuted, fontSize: 12, marginRight: 8 },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  fabText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 4 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
  },
  flex: { flex: 1 },
  optionTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  optionSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
