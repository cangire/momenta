import Ionicons from "@expo/vector-icons/Ionicons";
import { CREATION_KIND_LABELS_TR, type Creation, type CreationKind, type Meme } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";

export type CommunityEntry = { kind: "creation"; at: string; c: Creation } | { kind: "meme"; at: string; m: Meme };

export const KIND_ICON: Record<CreationKind, keyof typeof Ionicons.glyphMap> = {
  article: "document-text-outline",
  book: "book-outline",
  film: "film-outline",
  series: "tv-outline",
  animation: "color-palette-outline",
  game: "game-controller-outline",
  music: "musical-notes-outline",
};

export const entryKey = (e: CommunityEntry) => (e.kind === "creation" ? `c-${e.c.id}` : `m-${e.m.id}`);

/** Eserler ve memeler, tarihe göre karışık. */
export function mergeEntries(creations: Creation[], memes: Meme[]): CommunityEntry[] {
  return [
    ...creations.map((c): CommunityEntry => ({ kind: "creation", at: c.createdAt, c })),
    ...memes.map((m): CommunityEntry => ({ kind: "meme", at: m.createdAt, m })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Küçük kare kutu: kapak (ya da meme), başlık, tür. Dokununca eser / meme sayfası açılır.
 * Liste çok uzamasın diye ayrıntılar (açıklama, yorumlar) sayfada.
 */
export function CommunityTile({ entry, width }: { entry: CommunityEntry; width: number }) {
  if (entry.kind === "meme") {
    const m = entry.m;
    return (
      <Link href={{ pathname: "/meme/[id]", params: { id: m.id } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <View style={{ width }}>
            <View style={[styles.square, { width, height: width }]}>
              <MemeView meme={{ ...m, aspect: 1 }} spoiler={m.hasSpoiler} radius={10} voice="badge" />
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {m.topText || m.bottomText || m.media?.title || "Meme"}
            </Text>
            <View style={styles.meta}>
              <Ionicons name="happy-outline" size={11} color={colors.accent} />
              <Text style={styles.kind} numberOfLines={1}>
                GIF / meme · ♥ {m.likeCount}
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
      <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
        <View style={{ width }}>
          {c.coverUrl ? (
            <Image
              source={c.coverUrl}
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
              {CREATION_KIND_LABELS_TR[c.kind]}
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
  kind: { color: colors.textMuted, fontSize: 10, fontWeight: "600", flexShrink: 1 },
});
