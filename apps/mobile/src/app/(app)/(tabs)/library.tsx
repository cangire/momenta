import Ionicons from "@expo/vector-icons/Ionicons";
import {
  LIBRARY_SECTION_LABELS_TR,
  LIBRARY_SECTION_ORDER,
  MEDIA_TYPES,
  MEDIA_TYPE_LABELS_TR,
  OWNED_PLATFORM_LABELS_TR,
  libraryStatusLabel,
  librarySectionOf,
  type LibraryItem,
  type LibrarySection,
  type MediaType,
} from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { SteamCard } from "@/components/steam-card";
import { XboxCard } from "@/components/xbox-card";
import { colors } from "@/constants/colors";
import { listLibrary } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";

type TypeFilter = "all" | MediaType;
type SectionFilter = "all" | LibrarySection;

/** "Tümü" görünümünde her bölümün ön izlemesi. */
const PREVIEW = 5;
/** Tek bölüm seçiliyken kaydırdıkça eklenen kayıt sayısı. */
const PAGE = 30;

const normalize = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "");

function formatPlaytime(minutes: number): string {
  return minutes < 60 ? `${minutes} dk` : `${Math.round(minutes / 60)} saat`;
}

/** Bölüm çipleri için kısa adlar. */
const SECTION_SHORT: Record<LibrarySection, string> = {
  in_progress: "Devam",
  backlog: "Sırada",
  wishlist: "İstek listesi",
  completed: "Bitti",
  dropped: "Bırakıldı",
};

export default function LibraryScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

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

  function selectSection(next: SectionFilter) {
    setSectionFilter(next);
    setLimit(PAGE);
  }

  const all = items ?? [];
  const availableTypes = MEDIA_TYPES.filter((t) => all.some((i) => i.media.type === t));
  const activeType: TypeFilter = typeFilter !== "all" && !availableTypes.includes(typeFilter) ? "all" : typeFilter;
  const q = normalize(query.trim());
  const visible = all.filter(
    (i) =>
      (activeType === "all" || i.media.type === activeType) &&
      (!q || normalize(i.media.title).includes(q) || normalize(i.media.originalTitle ?? "").includes(q)),
  );
  const countBySection = (key: LibrarySection) => visible.filter((i) => librarySectionOf(i) === key).length;
  const availableSections = LIBRARY_SECTION_ORDER.filter((key) => countBySection(key) > 0);
  const activeSection: SectionFilter =
    sectionFilter !== "all" && !availableSections.includes(sectionFilter) ? "all" : sectionFilter;

  // Tümü: her bölümden kısa ön izleme ("Tümünü gör" ile o bölüme geçilir).
  // Tek bölüm: kaydırdıkça yüklenen tam liste. Arama varken eşleşmelerin hepsi.
  const sections = LIBRARY_SECTION_ORDER.filter((key) => activeSection === "all" || key === activeSection)
    .map((key) => {
      const matching = visible.filter((i) => librarySectionOf(i) === key);
      const shown = q ? matching.length : activeSection === "all" ? PREVIEW : limit;
      return { key, title: LIBRARY_SECTION_LABELS_TR[key], total: matching.length, data: matching.slice(0, shown) };
    })
    .filter((s) => s.total > 0);

  const header = (
    <View style={styles.header}>
      {all.length > 10 ? (
        <TextField
          placeholder="Kütüphanende ara…"
          value={query}
          onChangeText={setQuery}
          style={styles.search}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
      ) : null}

      {availableTypes.length > 1 ? (
        <ChipRow
          options={["all", ...availableTypes] as TypeFilter[]}
          selected={activeType}
          label={(f) => (f === "all" ? "Tümü" : MEDIA_TYPE_LABELS_TR[f])}
          count={(f) => (f === "all" ? all.length : all.filter((i) => i.media.type === f).length)}
          onSelect={setTypeFilter}
        />
      ) : null}

      {availableSections.length > 1 ? (
        <ChipRow
          options={["all", ...availableSections] as SectionFilter[]}
          selected={activeSection}
          label={(s) => (s === "all" ? "Hepsi" : SECTION_SHORT[s])}
          count={(s) => (s === "all" ? visible.length : countBySection(s))}
          onSelect={selectSection}
          small
        />
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.headingRow}>
        <Text style={styles.heading}>Kütüphanem</Text>
        <Link href="/bulk-add" asChild>
          <Pressable style={styles.bulkButton} hitSlop={6}>
            <Text style={styles.bulkText}>+ Toplu ekle</Text>
          </Pressable>
        </Link>
      </View>
      {/* Arama ve filtreler sabit: uzun listede yukarı kaydırmak gerekmez. */}
      {header}

      <SectionList
        ListHeaderComponent={
          <>
            {!q ? <SteamCard onSynced={load} /> : null}
            {!q ? <XboxCard onSynced={load} /> : null}
            {!q ? (
              // Spotify / YouTube Music: API sınırları yüzünden hesap bağlama yerine dosyadan aktarma.
              <Link href="/music-import" asChild>
                <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                  <View style={styles.importCard}>
                    <Ionicons name="musical-notes" size={22} color="#1DB954" />
                    <View style={styles.importInfo}>
                      <Text style={styles.importTitle}>Spotify / YouTube Music&apos;ten aktar</Text>
                      <Text style={styles.importSub}>Kayıtlı şarkıların, albümlerin, sanatçıların ve podcastlerin</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </View>
                </Pressable>
              </Link>
            ) : null}
            {items === null && !error ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
            {error ? <Text style={styles.message}>{error}</Text> : null}
            {items !== null && items.length === 0 ? (
              <Text style={styles.message}>
                Kütüphanen boş. Ara sekmesinden bir şey bul ve &quot;İzledim&quot;, &quot;İzliyorum&quot; ya da
                &quot;İzleyeceğim&quot; olarak işaretle.
              </Text>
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
        // Tek bölüm seçiliyken sona yaklaşınca devamını göster.
        onEndReached={() => {
          if (activeSection !== "all" && sections[0] && sections[0].data.length < sections[0].total) {
            setLimit((l) => l + PAGE);
          }
        }}
        onEndReachedThreshold={0.5}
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
                        {`  · ${item.ownedPlatform ? (OWNED_PLATFORM_LABELS_TR[item.ownedPlatform] ?? "Sahibim") : "Sahibim"}`}
                      </Text>
                    ) : item.source === "xbox" ? (
                      // Xbox oynanan oyunları verir (Game Pass dahil); sahiplik değil, platform bilgisi.
                      <Text style={styles.xbox}>{"  · Xbox"}</Text>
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
          activeSection === "all" && section.data.length < section.total ? (
            <Pressable onPress={() => selectSection(section.key)} style={styles.more} hitSlop={6}>
              <Text style={styles.moreText}>Tümünü gör ({section.total}) →</Text>
            </Pressable>
          ) : null
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

function ChipRow<T extends string>({
  options,
  selected,
  label,
  count,
  onSelect,
  small,
}: {
  options: T[];
  selected: T;
  label: (o: T) => string;
  count: (o: T) => number;
  onSelect: (o: T) => void;
  small?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
      {options.map((o) => {
        const isSelected = o === selected;
        return (
          <Pressable
            key={o}
            onPress={() => onSelect(o)}
            style={[styles.chip, small && styles.chipSmall, isSelected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, small && styles.chipTextSmall, isSelected && styles.chipTextSelected]}>
              {label(o)} {count(o)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  importCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  importInfo: { flex: 1, gap: 2 },
  importTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  importSub: { color: colors.textMuted, fontSize: 12 },
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bulkButton: {
    marginTop: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  bulkText: { color: colors.accent, fontSize: 13, fontWeight: "800" },
  heading: { color: colors.text, fontSize: 28, fontWeight: "800", marginTop: 8 },
  header: { gap: 8, paddingBottom: 6 },
  spinner: { marginTop: 24 },
  message: { color: colors.textMuted, fontSize: 15, lineHeight: 22, marginTop: 24, textAlign: "center" },
  search: { marginTop: 10, paddingVertical: 11 },
  // ScrollView varsayılan olarak küçülebilir (flexShrink: 1); uzun listede çipler yarım kalmasın.
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  chipSmall: { paddingHorizontal: 11, paddingVertical: 5 },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  chipTextSmall: { fontSize: 13 },
  chipTextSelected: { color: colors.text },
  list: { paddingBottom: 24 },
  sectionHeader: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 20, marginBottom: 4 },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  more: { paddingVertical: 12, alignItems: "center" },
  moreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  separator: { height: 1, backgroundColor: colors.border },
  status: { color: colors.textSoft, fontSize: 13, fontWeight: "700", marginTop: 2 },
  rating: { color: "#FBBF24" },
  playtime: { color: colors.textMuted, fontWeight: "600" },
  owned: { color: "#34D399", fontWeight: "700" },
  xbox: { color: "#5DC21E", fontWeight: "700" },
});
