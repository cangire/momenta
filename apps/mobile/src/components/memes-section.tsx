import Ionicons from "@expo/vector-icons/Ionicons";
import type { Meme } from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { getMemes } from "@/lib/memes";

const W = 150;
/** Rafta en fazla bu kadar; gerisi "Tümü" sayfasında (ızgara, sıralama). */
const SHELF = 8;

/**
 * İçerik sayfasında memeler: en popüler 8 kare önizleme + "Tümü" kartı (bütün memeler ızgarada) ve "Meme yap".
 * Sayfaya dönünce yenilenir.
 */
export function MemesSection({ mediaId, title }: { mediaId: string; title: string }) {
  const [memes, setMemes] = useState<Meme[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMemes({ mediaId, popular: true })
        .then((list) => !cancelled && setMemes(list))
        .catch(() => !cancelled && setMemes([]));
      return () => {
        cancelled = true;
      };
    }, [mediaId]),
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>
          Memeler {memes?.length ? <Text style={styles.count}>{memes.length >= 30 ? "30+" : memes.length}</Text> : null}
        </Text>
        <Link href={{ pathname: "/meme-new", params: { mediaId, title } }} asChild>
          <Pressable style={styles.make} hitSlop={6}>
            <Ionicons name="color-wand-outline" size={16} color={colors.text} />
            <Text style={styles.makeText}>Meme yap</Text>
          </Pressable>
        </Link>
      </View>
      {memes && memes.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {memes.slice(0, SHELF).map((m) => (
            <Link key={m.id} href={{ pathname: "/meme/[id]", params: { id: m.id } }} asChild>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                <View style={styles.card}>
                  {/* Önizlemede yükseklik sabit: dikey görseller rafı uzatmasın. */}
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
          ))}
          {memes.length > SHELF ? (
            <Link href={{ pathname: "/meme-list", params: { mediaId, title } }} asChild>
              <Pressable style={({ pressed }) => [styles.card, styles.all, pressed && { opacity: 0.7 }]}>
                <Ionicons name="grid-outline" size={26} color={colors.text} />
                <Text style={styles.allText}>Tümünü gör</Text>
              </Pressable>
            </Link>
          ) : null}
        </ScrollView>
      ) : memes ? (
        <Text style={styles.empty}>Henüz meme yok. İlkini sen yap: bir sahne seç, repliği yaz.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 28, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  title: { color: colors.text, fontSize: 19, fontWeight: "800" },
  count: { color: colors.textMuted, fontSize: 16, fontWeight: "600" },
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
  row: { paddingHorizontal: 20, gap: 12 },
  card: { width: W },
  all: {
    height: W,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.surface,
  },
  allText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  metaText: { color: colors.textMuted, fontSize: 12, flexShrink: 1 },
  empty: { color: colors.textMuted, fontSize: 14, paddingHorizontal: 20 },
});
