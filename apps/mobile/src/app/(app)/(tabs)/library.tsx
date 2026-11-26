import {
  LIBRARY_SECTION_LABELS_TR,
  LIBRARY_SECTION_ORDER,
  OWNED_PLATFORM_LABELS_TR,
  librarySectionOf,
  MEDIA_TYPES,
  MEDIA_TYPE_LABELS_TR,
  libraryStatusLabel,
  type LibraryItem,
  type MediaType,
} from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, SectionList, StyleSheet, Text, View } from "react-native";

import { TextField } from "@/components/form";
import { SafeAreaView } from "react-native-safe-area-context";

import { MediaRow } from "@/components/media-row";
import { SteamCard } from "@/components/steam-card";
import { colors } from "@/constants/colors";
import { listLibrary } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";

type Filter = "all" | MediaType;

/** Her bölümde başta kaç kayıt gösterilir; "Daha fazla" her basışta bu kadar ekler. */
const PAGE = 10;

const normalize = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function formatPlaytime(minutes: number): string {
  return minutes < 60 ? `${minutes} dk` : `${Math.round(minutes / 60)} saat`;
}

export default function LibraryScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  // Bölüm başına gösterilen kayıt sayısı (sayfalama).
  const [limits, setLimits] = useState<Partial<Record<string, number>>>({});

  // Yükler; dönen fonksiyon bekleyen isteğin sonucunu yok sayar.
  const load = useCallback(() => {
    if (!userId) return;
    let cancelled = false;
    listLibrary(userId)
      .then((data) => {
        if (cancelled) return;
        setItems(data);
        setError(null);
      })
      .catch(() => !cancelled && setError("Kütüphane yüklenemedi."));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Sekmeye her dönüldüğünde yenile — detay sayfasında yapılan değişiklikler görünsün.
  useFocusEffect(load);

  const all = items ?? [];
  const availableTypes = MEDIA_TYPES.filter((t) => all.some((i) => i.media.type === t));
  const activeFilter: Filter = filter !== "all" && !availableTypes.includes(filter) ? "all" : filter;
  const q = normalize(query.trim());
  const visible = all.filter(
    (i) =>
      (activeFilter === "all" || i.media.type === activeFilter) &&
      (!q || normalize(i.media.title).includes(q) || normalize(i.media.originalTitle ?? "").includes(q)),
  );
  const sections = LIBRARY_SECTION_ORDER.map((key) => {
    const matching = visible.filter((i) => librarySectionOf(i) === key);
    // Arama yaparken tüm eşleşmeleri göster; değilse sayfala.
    const limit = q ? matching.length : (limits[key] ?? PAGE);
    return {
      key,
      title: LIBRARY_SECTION_LABELS_TR[key],
      total: matching.length,
      data: matching.slice(0, limit),
    };
  }).filter((s) => s.total > 0);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <SectionList
        ListHeaderComponent={
          <>
            <Text style={styles.heading}>Kütüphanem</Text>
            <SteamCard onSynced={load} />

            {items === null && !error ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
            {error ? <Text style={styles.message}>{error}</Text> : null}
            {items !== null && items.length === 0 ? (
              <Text style={styles.message}>
                Kütüphanen boş. Ara sekmesinden bir şey bul ve &quot;İzledim&quot;, &quot;İzliyorum&quot; ya da
                &quot;İzleyeceğim&quot; olarak işaretle.
              </Text>
            ) : null}

            {all.length > 10 ? (
              <TextField
                placeholder="Kütüphanende ara…"
                value={query}
                onChangeText={setQuery}
                style={styles.search}
                clearButtonMode="while-editing"
              />
            ) : null}

            {availableTypes.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.filterScroll}
                contentContainerStyle={styles.filters}
              >
                {(["all", ...availableTypes] as Filter[]).map((f) => {
                  const selected = f === activeFilter;
                  const count = f === "all" ? all.length : all.filter((i) => i.media.type === f).length;
                  return (
                    <Pressable
                      key={f}
                      onPress={() => setFilter(f)}
                      style={[styles.filterChip, selected && styles.filterChipSelected]}
                    >
                      <Text style={[styles.filterText, selected && styles.filterTextSelected]}>
                        {f === "all" ? "Tümü" : MEDIA_TYPE_LABELS_TR[f]} {count}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
            {q && sections.length === 0 ? <Text style={styles.message}>Eşleşen kayıt yok.</Text> : null}
          </>
        }
        sections={sections}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.media.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader}>
            {section.title} <Text style={styles.sectionCount}>{section.total}</Text>
          </Text>
        )}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <MediaRow
                item={item.media}
                footer={
                  <Text style={styles.status}>
                    {libraryStatusLabel(item.media.type, item.status)}
                    {item.owned ? (
                      <Text style={styles.owned}>
                        {`  · ${item.ownedPlatform ? OWNED_PLATFORM_LABELS_TR[item.ownedPlatform] ?? "Sahibim" : "Sahibim"}`}
                      </Text>
                    ) : null}
                    {item.rating ? <Text style={styles.rating}>{`  ★ ${item.rating}/10`}</Text> : null}
                    {item.playtimeMinutes ? (
                      <Text style={styles.playtime}>{`  · ${formatPlaytime(item.playtimeMinutes)}`}</Text>
                    ) : null}
                  </Text>
                }
              />
            </Pressable>
          </Link>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length < section.total ? (
            <Pressable
              onPress={() =>
                setLimits((l) => ({ ...l, [section.key]: section.data.length + PAGE * 2 }))
              }
              style={styles.more}
              hitSlop={6}
            >
              <Text style={styles.moreText}>
                Daha fazla göster ({section.total - section.data.length} kaldı)
              </Text>
            </Pressable>
          ) : null
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  heading: { color: colors.text, fontSize: 28, fontWeight: "800", marginTop: 8, marginBottom: 8 },
  spinner: { marginTop: 24 },
  message: { color: colors.textMuted, fontSize: 15, lineHeight: 22, marginTop: 24, textAlign: "center" },
  filterScroll: { flexGrow: 0, marginTop: 8 },
  filters: { gap: 8 },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  filterTextSelected: { color: colors.text },
  list: { paddingBottom: 24 },
  sectionHeader: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 20, marginBottom: 4 },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  search: { marginTop: 10, paddingVertical: 11 },
  more: { paddingVertical: 12, alignItems: "center" },
  moreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  separator: { height: 1, backgroundColor: colors.border },
  status: { color: colors.textSoft, fontSize: 13, fontWeight: "700", marginTop: 2 },
  rating: { color: "#FBBF24" },
  playtime: { color: colors.textMuted, fontWeight: "600" },
  owned: { color: "#34D399", fontWeight: "700" },
});
