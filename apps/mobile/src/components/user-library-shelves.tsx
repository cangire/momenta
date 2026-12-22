import { MEDIA_TYPES, type LibraryItem, type MediaType } from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, ScrollView, StyleSheet, Text, View } from "react-native";

import { LibraryPoster } from "@/components/library-poster";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { listLibrary } from "@/lib/library";
import { mediaTypeLabels } from "@/lib/labels";
import { t } from "@/lib/i18n";

export type FriendSection = "now" | "want" | "favorites" | "done";

export const sectionTitles = (): Record<FriendSection, string> => ({
  now: t("userLibraryShelves.now"),
  want: t("userLibraryShelves.want"),
  favorites: t("userLibraryShelves.favorites"),
  done: t("userLibraryShelves.done"),
});

/** Bir bölümün öğeleri: "şu an" devam edenler, "istedikleri" sıradakiler / istek listesi, vb. */
export function sectionItems(items: LibraryItem[], section: FriendSection): LibraryItem[] {
  switch (section) {
    case "now":
      return items.filter((i) => i.status === "in_progress");
    case "want":
      return items.filter((i) => i.status === "planned");
    case "favorites":
      return items
        .filter((i) => (i.rating ?? 0) >= 8)
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.updatedAt.localeCompare(a.updatedAt));
    case "done":
      return items.filter((i) => i.status === "completed");
  }
}

const CARD = 100;
const PREVIEW = 15;

/**
 * Arkadaş profili: ne oynuyor / izliyor / okuyor, neleri istiyor, en sevdikleri, son bitirdikleri.
 * Türe göre süzülür; "Tümü" bölümün tam listesini açar.
 */
export function UserLibraryShelves({ userId, name }: { userId: string; name: string }) {
  const [items, setItems] = useState<{ userId: string; list: LibraryItem[] } | null>(null);
  const [type, setType] = useState<MediaType | "all">("all");

  useEffect(() => {
    let cancelled = false;
    listLibrary(userId)
      .then((list) => !cancelled && setItems({ userId, list }))
      .catch(() => !cancelled && setItems({ userId, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const all = items?.userId === userId ? items.list : [];
  if (all.length === 0) return null;
  const types = MEDIA_TYPES.filter((mt) => all.some((i) => i.media.type === mt));
  const activeType = type !== "all" && !types.includes(type) ? "all" : type;
  const visible = activeType === "all" ? all : all.filter((i) => i.media.type === activeType);

  return (
    <View style={styles.wrap}>
      {types.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chips}
        >
          {(["all", ...types] as (MediaType | "all")[]).map((mt) => {
            const n = mt === "all" ? all.length : all.filter((i) => i.media.type === mt).length;
            return (
              <Pressable key={mt} onPress={() => setType(mt)} style={[styles.chip, activeType === mt && styles.chipOn]}>
                <Text style={[styles.chipText, activeType === mt && styles.chipTextOn]}>
                  {mt === "all" ? t("userLibraryShelves.all") : mediaTypeLabels()[mt]} {n}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {(Object.keys(sectionTitles()) as FriendSection[]).map((section) => {
        const list = sectionItems(visible, section);
        if (list.length === 0) return null;
        return (
          <View key={section} style={styles.shelf}>
            <View style={styles.header}>
              <Text style={styles.title}>
                {sectionTitles()[section]} <Text style={styles.count}>{list.length}</Text>
              </Text>
              {list.length > PREVIEW ? (
                <Link href={{ pathname: "/user-library", params: { userId, name, section, type: activeType } }} asChild>
                  <Pressable hitSlop={8}>
                    <Text style={styles.more}>{t("userLibraryShelves.allArrow")}</Text>
                  </Pressable>
                </Link>
              ) : null}
            </View>
            <FlatList
              horizontal
              data={list.slice(0, PREVIEW)}
              keyExtractor={(i) => i.media.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.row}
              renderItem={({ item }) => <LibraryPoster item={item} width={CARD} />}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 18 },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
  shelf: { marginTop: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  more: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  row: { gap: 12 },
});
