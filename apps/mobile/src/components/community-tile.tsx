import Ionicons from "@expo/vector-icons/Ionicons";
import { type Creation, type CreationKind, type Meme } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { MemeView } from "@/components/meme-view";
import { groupByScene } from "@/components/memes-section";
import { colors } from "@/constants/colors";
import { MEME_WORDS, memeCountLabel, memeKind } from "@/lib/memes";
import { creationKindLabels } from "@/lib/labels";

export type CommunityEntry =
  { kind: "creation"; at: string; c: Creation } | { kind: "meme"; at: string; m: Meme; count: number; scene: string };

export const KIND_ICON: Record<CreationKind, keyof typeof Ionicons.glyphMap> = {
  article: "document-text-outline",
  book: "book-outline",
  film: "film-outline",
  series: "tv-outline",
  animation: "color-palette-outline",
  game: "game-controller-outline",
  music: "musical-notes-outline",
};

export const entryKey = (e: CommunityEntry) => (e.kind === "creation" ? `c-${e.c.id}` : `m-${e.scene}`);

/** Eserler ve memeler, tarihe göre karışık. Aynı sahneden (aynı kare / aynı video) memeler tek kutuda. */
export function mergeEntries(creations: Creation[], memes: Meme[]): CommunityEntry[] {
  return [
    ...creations.map((c): CommunityEntry => ({ kind: "creation", at: c.createdAt, c })),
    ...groupByScene(memes).map(({ meme: m, count, scene }): CommunityEntry => ({
      kind: "meme",
      at: m.createdAt,
      m,
      count,
      scene,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Küçük kare kutu: kapak (ya da meme), başlık, tür. Dokununca eser / meme sayfası açılır.
 * Liste çok uzamasın diye ayrıntılar (açıklama, yorumlar) sayfada.
 */
export function CommunityTile({
  entry,
  width,
  onLongPress,
}: {
  entry: CommunityEntry;
  width: number;
  /** Basılı tutunca (ör. profilde paylaş / sabitle / sil menüsü). */
  onLongPress?: () => void;
}) {
  if (entry.kind === "meme") {
    const { m, count, scene } = entry;
    const w = MEME_WORDS[memeKind(m)];
    return (
      <Link
        href={
          count > 1
            ? {
                pathname: "/meme-list",
                params: { scene, kind: memeKind(m), ...(m.media ? { mediaId: m.media.id, title: m.media.title } : {}) },
              }
            : { pathname: "/meme/[id]", params: { id: m.id } }
        }
        asChild
      >
        <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }} onLongPress={onLongPress} delayLongPress={350}>
          <View style={{ width }}>
            <View style={[styles.square, { width, height: width }]}>
              <MemeView meme={{ ...m, aspect: 1 }} spoiler={m.hasSpoiler} radius={10} voice="badge" />
              {count > 1 ? (
                <View style={styles.stack}>
                  <Ionicons name="copy-outline" size={10} color="#fff" />
                  <Text style={styles.stackText}>{count}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {m.topText || m.bottomText || m.media?.title || w.one}
            </Text>
            <View style={styles.meta}>
              <Ionicons name={m.isClip ? "film-outline" : "image-outline"} size={11} color={colors.accent} />
              <Text style={styles.kind} numberOfLines={1}>
                {count > 1
                  ? t("communityTile.sameScene", { what: memeCountLabel(memeKind(m), count) })
                  : `${w.one} · ♥ ${m.likeCount}`}
              </Text>
            </View>
          </View>
        </Pressable>
      </Link>
    );
  }
  const c = entry.c;
  return (
    <Link href={{ pathname: "/creation/[id]", params: { id: c.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }} onLongPress={onLongPress} delayLongPress={350}>
        <View style={{ width }}>
          {c.coverUrl ? (
            <Image
              source={c.coverUrl}
              recyclingKey={c.coverUrl}
              style={[styles.square, { width, height: width }]}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={[styles.square, styles.placeholder, { width, height: width }]}>
              <Ionicons name={KIND_ICON[c.kind]} size={width * 0.32} color={colors.accent} />
            </View>
          )}
          <Text style={styles.title} numberOfLines={2}>
            {c.title}
          </Text>
          <View style={styles.meta}>
            <Ionicons name={KIND_ICON[c.kind]} size={11} color={colors.accent} />
            <Text style={styles.kind} numberOfLines={1}>
              {creationKindLabels()[c.kind]}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  square: { borderRadius: 10, overflow: "hidden", backgroundColor: colors.surface },
  placeholder: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 12, fontWeight: "700", marginTop: 5 },
  meta: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 },
  stack: {
    position: "absolute",
    top: 5,
    left: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  stackText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  kind: { color: colors.textMuted, fontSize: 12, fontWeight: "600", flexShrink: 1 },
});
