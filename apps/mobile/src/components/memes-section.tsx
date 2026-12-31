import Ionicons from "@expo/vector-icons/Ionicons";
import type { Meme } from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { LoadError } from "@/components/load-error";
import { useEntryMenu } from "@/components/entry-menu";
import { MemeView } from "@/components/meme-view";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { klipyAvailable } from "@/lib/klipy";
import { t } from "@/lib/i18n";
import { getMemes, getMemeScenes, MEME_WORDS, memeCountLabel, type MemeKind } from "@/lib/memes";

const W = 150;
/** Rafta en fazla bu kadar; gerisi "Tümü" sayfasında (ızgara, sıralama). */
const SHELF = 8;

/**
 * İçerik sayfasında anlıklar (görsel) ya da kesitler (video): en popüler 8 önizleme + "Tümü" kartı ve "… yap".
 * Sayfaya dönünce yenilenir.
 */
/**
 * Aynı sahneye (aynı görsele) yapılmış memeler tek kartta: en beğenileni öne çıkar, üstünde "N meme" yazar ve
 * dokununca o sahnenin bütün memeleri açılır. Raf sürekli aynı kare tekrarlanıyormuş gibi görünmesin.
 */
export function groupByScene(
  memes: Meme[],
  scenes: Map<string, string> = new Map(),
): { meme: Meme; count: number; scene: string }[] {
  const groups = new Map<string, { meme: Meme; count: number; scene: string }>();
  for (const m of memes) {
    const key = m.scene ?? scenes.get(m.id) ?? m.imageUrl;
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { meme: m, count: 1, scene: key });
  }
  return [...groups.values()];
}

export function MemesSection({ mediaId, title, kind }: { mediaId: string; title: string; kind: MemeKind }) {
  const w = MEME_WORDS[kind];
  const [memes, setMemes] = useState<Meme[] | null>(null);
  // Kaynak sahneler (katmanlı memeler ayrı dosya; aynı kareden yapılanlar bununla gruplanır).
  const [scenes, setScenes] = useState<Map<string, string>>(new Map());
  // Basılı tutma menüsü (yıldızla, sen de yap, paylaş; kendininse düzenle, sil).
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);
  const { open, menu } = useEntryMenu(() => setVersion((v) => v + 1));

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMemes({ mediaId, popular: true, kind })
        .then(async (list) => {
          const sc = await getMemeScenes(list.map((m) => m.id)).catch(() => new Map<string, string>());
          if (cancelled) return;
          setScenes(sc);
          setMemes(list);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mediaId, kind, version]),
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>
          {w.many}{" "}
          {memes?.length ? <Text style={styles.count}>{memes.length >= 30 ? "30+" : memes.length}</Text> : null}
        </Text>
        <Link
          href={{ pathname: "/meme-new", params: { mediaId, title, ...(kind === "clip" ? { mode: "dub" } : {}) } }}
          asChild
        >
          <Pressable style={styles.make} hitSlop={6}>
            <Ionicons name="color-wand-outline" size={16} color={colors.text} />
            <Text style={styles.makeText}>{t("memesSection.make", { item: w.one })}</Text>
          </Pressable>
        </Link>
        {kind !== "clip" && klipyAvailable ? (
          <Link href={{ pathname: "/gifs", params: { mediaId, title } }} asChild>
            <Pressable style={styles.make} hitSlop={6} accessibilityLabel={t("klipy.title")}>
              <Ionicons name="happy-outline" size={16} color={colors.text} />
              <Text style={styles.makeText}>GIF</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
      {memes && memes.length > 0 ? (
        <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {groupByScene(memes, scenes)
            .slice(0, SHELF)
            .map(({ meme: m, count, scene }) => (
              <Link
                key={m.id}
                href={
                  count > 1
                    ? { pathname: "/meme-list", params: { mediaId, title, scene, kind } }
                    : { pathname: "/meme/[id]", params: { id: m.id } }
                }
                asChild
              >
                <Pressable
                  style={({ pressed }) => pressed && { opacity: 0.7 }}
                  onLongPress={() => open({ kind: "meme", m, single: count === 1 })}
                  delayLongPress={350}
                >
                  <View style={styles.card}>
                    {/* Önizlemede yükseklik sabit: dikey görseller rafı uzatmasın. */}
                    <MemeView meme={{ ...m, aspect: 1 }} spoiler={m.hasSpoiler} radius={10} voice="badge" />
                    {count > 1 ? (
                      <View style={styles.stack}>
                        <Ionicons name="copy-outline" size={12} color="#fff" />
                        <Text style={styles.stackText}>{memeCountLabel(kind, count)}</Text>
                      </View>
                    ) : null}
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
          {groupByScene(memes, scenes).length > SHELF || memes.length > SHELF ? (
            <Link href={{ pathname: "/meme-list", params: { mediaId, title, kind } }} asChild>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                <View style={[styles.card, styles.all]}>
                  <Ionicons name="grid-outline" size={26} color={colors.text} />
                  <Text style={styles.allText}>{t("common.seeAll")}</Text>
                </View>
              </Pressable>
            </Link>
          ) : null}
        </ScrollView>
      ) : memes ? (
        <Text style={styles.empty}>{kind === "clip" ? t("memesSection.emptyClip") : t("memesSection.emptyStill")}</Text>
      ) : failed ? (
        <LoadError
          onRetry={() => {
            setFailed(false);
            setVersion((v) => v + 1);
          }}
        />
      ) : null}
      {menu}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 28, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20 },
  title: { flex: 1, color: colors.text, fontSize: 19, fontWeight: "800" },
  count: { color: colors.textMuted, fontSize: 16, fontWeight: "600" },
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
  row: { paddingHorizontal: 20, gap: 12 },
  card: { width: W },
  stack: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  stackText: { color: "#fff", fontSize: 11, fontWeight: "800" },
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
