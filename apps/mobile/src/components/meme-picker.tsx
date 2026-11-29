import Ionicons from "@expo/vector-icons/Ionicons";
import type { MemeImage } from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { getMemes, getStarredMemes } from "@/lib/memes";

type Tab = "media" | "starred" | "recent";
type Item = Pick<MemeImage, "id" | "imageUrl" | "aspect" | "topText" | "bottomText">;

/**
 * Sohbette GIF / meme seçici: konuşulan içeriğin memeleri, yıldızladıkların ve en yeniler.
 * Seçince `onPick(memeId)` çağrılır; pencere kapanır.
 */
export function MemePicker({
  visible,
  onClose,
  onPick,
  mediaId,
  mediaTitle,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (memeId: string) => void;
  mediaId?: string | null;
  mediaTitle?: string | null;
}) {
  const [tab, setTab] = useState<Tab>(mediaId ? "media" : "starred");
  // Sonuçlar hangi sekmeye ait olduğuyla tutulur: sekme değişince eski liste görünmez (yükleniyor).
  const [loaded, setLoaded] = useState<{ key: string; list: Item[] } | null>(null);
  const key = `${tab}:${mediaId ?? ""}`;
  const items = loaded?.key === key ? loaded.list : null;

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const load =
      tab === "starred" ? getStarredMemes() : getMemes(tab === "media" && mediaId ? { mediaId, popular: true } : {});
    load.then((list) => !cancelled && setLoaded({ key, list })).catch(() => !cancelled && setLoaded({ key, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [visible, tab, mediaId, key]);

  const tabs: [Tab, string][] = [
    ...(mediaId ? ([["media", "Bu içerik"]] as [Tab, string][]) : []),
    ["starred", "Yıldızlı"],
    ["recent", "En yeni"],
  ];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title}>Anlık / kesit gönder</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.tabs}>
          {tabs.map(([key, label]) => (
            <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabOn]}>
              <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <FlatList
          data={items ?? []}
          keyExtractor={(m) => m.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.grid}
          ListEmptyComponent={
            items === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.empty}>
                  {tab === "starred"
                    ? "Henüz yıldızladığın bir şey yok. Beğendiğin bir anlığın ya da kesitin sayfasında yıldıza dokun."
                    : "Henüz anlık ya da kesit yok."}
                </Text>
                {tab === "media" && mediaId ? (
                  <Link href={{ pathname: "/meme-new", params: { mediaId, title: mediaTitle ?? "" } }} asChild>
                    <Pressable onPress={onClose} style={styles.make}>
                      <Ionicons name="color-wand-outline" size={16} color={colors.text} />
                      <Text style={styles.makeText}>Bu içerik için anlık yap</Text>
                    </Pressable>
                  </Link>
                ) : null}
              </View>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}
              onPress={() => {
                onPick(item.id);
                onClose();
              }}
            >
              <MemeView meme={{ ...item, aspect: Math.max(item.aspect, 1) }} radius={10} voice="badge" />
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  tabs: {
    flexDirection: "row",
    marginHorizontal: 16,
    padding: 3,
    backgroundColor: colors.surface,
    borderRadius: 10,
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8 },
  tabOn: { backgroundColor: colors.accent },
  tabText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  grid: { padding: 16, gap: 10 },
  gridRow: { gap: 10 },
  cell: { flex: 1 / 2 },
  spinner: { marginTop: 40 },
  emptyBox: { alignItems: "center", gap: 14, marginTop: 40, paddingHorizontal: 20 },
  empty: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  make: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  makeText: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
