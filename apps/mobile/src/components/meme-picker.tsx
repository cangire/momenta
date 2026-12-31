import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import type { ChatGif, MemeImage } from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { KlipyGrid } from "@/components/klipy-grid";
import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { klipyAvailable, klipyCustomerId, toChatGif } from "@/lib/klipy";
import { getMemes, getStarredMemes } from "@/lib/memes";
import { useAuth } from "@/providers/auth-provider";

type Tab = "media" | "mine" | "starred" | "recent" | "gifs" | "stickers";
export type PickedMeme = Pick<MemeImage, "id" | "imageUrl" | "aspect" | "topText" | "bottomText">;

/**
 * Sohbette ve yorumlarda GIF / meme seçici: konuşulan içeriğin memeleri, seninkiler, yıldızladıkların ve en yeniler.
 * Seçince `onPick(memeId)` çağrılır; pencere kapanır.
 */
export function MemePicker({
  visible,
  onClose,
  onPick,
  onPickGif,
  mediaId,
  mediaTitle,
  title,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (memeId: string, meme: PickedMeme) => void;
  /** KLIPY GIF'i / çıkartması seçildi (verilmezse bu sekmeler görünmez). */
  onPickGif?: (gif: ChatGif, q: string) => void;
  mediaId?: string | null;
  mediaTitle?: string | null;
  /** Pencere başlığı (yoksa "Anlık / kesit gönder"). */
  title?: string;
}) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const customerId = klipyCustomerId(myId ?? "guest");
  const [tab, setTab] = useState<Tab>(mediaId ? "media" : "starred");
  const klipyTab = tab === "gifs" || tab === "stickers";
  // Sonuçlar hangi sekmeye ait olduğuyla tutulur: sekme değişince eski liste görünmez (yükleniyor).
  const [loaded, setLoaded] = useState<{ key: string; list: PickedMeme[] } | null>(null);
  const key = `${tab}:${mediaId ?? ""}`;
  const items = loaded?.key === key ? loaded.list : null;

  useEffect(() => {
    if (!visible || klipyTab) return;
    let cancelled = false;
    const load: Promise<PickedMeme[]> =
      tab === "starred"
        ? getStarredMemes()
        : tab === "mine"
          ? myId
            ? getMemes({ userId: myId })
            : Promise.resolve([])
          : getMemes(tab === "media" && mediaId ? { mediaId, popular: true } : {});
    load.then((list) => !cancelled && setLoaded({ key, list })).catch(() => !cancelled && setLoaded({ key, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [visible, tab, mediaId, key, klipyTab, myId]);

  const tabs: [Tab, string][] = [
    ...(mediaId ? ([["media", t("memePicker.tabMedia")]] as [Tab, string][]) : []),
    ["mine", t("memePicker.tabMine")],
    ["starred", t("memePicker.tabStarred")],
    ["recent", t("memePicker.tabRecent")],
    ...(onPickGif && klipyAvailable
      ? ([
          ["gifs", "GIF"],
          ["stickers", t("memePicker.tabStickers")],
        ] as [Tab, string][])
      : []),
  ];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title}>{title ?? t("memePicker.title")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.tabs}>
          {tabs.map(([key, label]) => (
            <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabOn]}>
              <Text style={[styles.tabText, tab === key && styles.tabTextOn]} numberOfLines={1} adjustsFontSizeToFit>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {klipyTab && onPickGif ? (
          <View style={styles.klipy}>
            <KlipyGrid
              key={tab}
              kind={tab}
              customerId={customerId}
              columns={tab === "stickers" ? 3 : 2}
              onPick={(item, q) => {
                onPickGif(toChatGif(tab, item), q);
                onClose();
              }}
            />
          </View>
        ) : (
          <FlatList
            {...listPerfClip}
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
                      ? t("memePicker.emptyStarred")
                      : tab === "mine"
                        ? t("memePicker.emptyMine")
                        : t("memePicker.empty")}
                  </Text>
                  {tab === "media" && mediaId ? (
                    <Link href={{ pathname: "/meme-new", params: { mediaId, title: mediaTitle ?? "" } }} asChild>
                      <Pressable onPress={onClose} style={styles.make}>
                        <Ionicons name="color-wand-outline" size={16} color={colors.text} />
                        <Text style={styles.makeText}>{t("memePicker.makeForTitle")}</Text>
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
                  onPick(item.id, item);
                  onClose();
                }}
              >
                <MemeView meme={{ ...item, aspect: Math.max(item.aspect, 1) }} radius={10} voice="badge" />
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  klipy: { flex: 1, paddingTop: 8 },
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
  tabOn: { backgroundColor: colors.accentFill },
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
    backgroundColor: colors.accentFill,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  makeText: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
