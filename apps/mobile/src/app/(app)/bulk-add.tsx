import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { MEDIA_TYPES, type LibraryStatus, type MediaType, type SearchResult } from "@momenta/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { SuggestionsList } from "@/components/suggestions-list";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { saveLibraryEntries } from "@/lib/library";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel, mediaTypeLabels, ownedPlatformLabels } from "@/lib/labels";
import { t } from "@/lib/i18n";

type Filter = "all" | MediaType;
const STATUSES: LibraryStatus[] = ["completed", "in_progress", "planned", "dropped"];
/** Seçim birden çok türü karıştırıyorsa türden bağımsız etiketler. */
const genericStatus = (): Record<LibraryStatus, string> => ({
  completed: t("bulkAdd.status.completed"),
  in_progress: t("bulkAdd.status.in_progress"),
  planned: t("bulkAdd.status.planned"),
  dropped: t("bulkAdd.status.dropped"),
});
const PLATFORMS = ["steam", "epic", "gog", "playstation", "xbox", "switch", "physical", "other"];

/**
 * Toplu ekleme: ara, birden çok içerik seç (seçim aramalar arasında korunur),
 * hepsine tek seferde durum ve isteğe bağlı sahiplik ver.
 */
/** Sahiplik işaretlenebilen türler (kütüphane kontrolleriyle aynı). */
const OWNABLE_TYPES = new Set<MediaType>(["game", "book", "manga", "novel", "comic", "audiobook"]);

export default function BulkAddScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query.trim());
  const [response, setResponse] = useState<{ query: string; results: SearchResult[] } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Map<string, SearchResult>>(new Map());
  const [step, setStep] = useState<"pick" | "apply">("pick");
  const [status, setStatus] = useState<LibraryStatus>("completed");
  const [owned, setOwned] = useState(false);
  const [platform, setPlatform] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (debounced.length < 2) return;
    let cancelled = false;
    supabase.functions
      .invoke<{ results: SearchResult[] }>("search", { body: { query: debounced } })
      .then(({ data }) => !cancelled && setResponse({ query: debounced, results: data?.results ?? [] }));
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const searching = debounced.length >= 2;
  const current = searching && response?.query === debounced ? response.results : null;
  const types = MEDIA_TYPES.filter((mt) => (current ?? []).some((r) => r.type === mt));
  const activeFilter: Filter = filter !== "all" && !types.includes(filter) ? "all" : filter;
  // Arama yokken seçilenleri göster (gözden geçirip çıkarmak için).
  const list = searching
    ? (current ?? []).filter((r) => activeFilter === "all" || r.type === activeFilter)
    : [...selected.values()];

  function toggle(item: SearchResult) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  }

  const selectedTypes = [...new Set([...selected.values()].map((s) => s.type))];
  const singleType = selectedTypes.length === 1 ? selectedTypes[0] : null;
  const ownable = selectedTypes.some((mt) => OWNABLE_TYPES.has(mt));
  const hasGames = selectedTypes.includes("game");

  async function save() {
    if (!userId) return;
    setSaving(true);
    setError(null);
    try {
      await saveLibraryEntries(userId, [...selected.keys()], {
        status,
        owned: ownable && owned,
        ownedPlatform: hasGames && owned ? platform : null,
      });
      router.back();
    } catch {
      setError(t("bulkAdd.saveFailed"));
      setSaving(false);
    }
  }

  if (step === "apply") {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.applyContent}>
          <Text style={styles.heading}>{t("bulkAdd.forCount", { count: selected.size })}</Text>

          <Text style={styles.label}>{t("bulkAdd.statusLabel")}</Text>
          <View style={styles.options}>
            {STATUSES.map((s) => (
              <Pressable key={s} onPress={() => setStatus(s)} style={[styles.option, status === s && styles.optionOn]}>
                <Text style={[styles.optionText, status === s && styles.optionTextOn]}>
                  {singleType ? libraryStatusLabel(singleType, s) : genericStatus()[s]}
                </Text>
              </Pressable>
            ))}
          </View>

          {ownable ? (
            <>
              <Text style={styles.label}>
                {selectedTypes.length > 1 ? t("bulkAdd.ownershipMixed") : t("bulkAdd.ownership")}
              </Text>
              <Pressable onPress={() => setOwned((v) => !v)} style={[styles.option, owned && styles.ownedOn]}>
                <Text style={[styles.optionText, owned && styles.optionTextOn]}>
                  {owned ? `✓ ${t("bulkAdd.iOwnIt")}` : t("bulkAdd.iOwnIt")}
                </Text>
              </Pressable>
              {owned && hasGames ? (
                <View style={[styles.options, styles.platforms]}>
                  {PLATFORMS.map((p) => (
                    <Pressable
                      key={p}
                      onPress={() => setPlatform(platform === p ? null : p)}
                      style={[styles.platform, platform === p && styles.ownedOn]}
                    >
                      <Text style={[styles.platformText, platform === p && styles.optionTextOn]}>
                        {ownedPlatformLabels()[p]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          <Text style={styles.note}>{t("bulkAdd.note")}</Text>
          <ErrorText>{error}</ErrorText>
          <View style={styles.applyActions}>
            <View style={styles.flex}>
              <Button variant="ghost" title={t("bulkAdd.back")} onPress={() => setStep("pick")} />
            </View>
            <View style={styles.flex}>
              <Button title={t("bulkAdd.addCount", { count: selected.size })} onPress={save} loading={saving} />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <View style={styles.top}>
        <TextField
          placeholder={t("bulkAdd.searchPlaceholder")}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
        {searching && types.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipScroll}
            contentContainerStyle={styles.chips}
          >
            {(["all", ...types] as Filter[]).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={[styles.chip, activeFilter === f && styles.optionOn]}
              >
                <Text style={[styles.chipText, activeFilter === f && styles.optionTextOn]}>
                  {f === "all" ? t("bulkAdd.all") : mediaTypeLabels()[f]}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {!searching ? (
          <Text style={styles.hint}>{selected.size === 0 ? t("bulkAdd.hintEmpty") : t("bulkAdd.hintSelected")}</Text>
        ) : null}
      </View>

      {searching && current === null ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}

      <FlatList
        {...listPerfClip}
        data={list}
        keyExtractor={(i) => i.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        // Arama yokken seçilenlerin altında öneriler: dokununca seçime eklenir.
        ListFooterComponent={
          !searching ? <SuggestionsList onToggle={toggle} exclude={new Set(selected.keys())} /> : undefined
        }
        renderItem={({ item }) => {
          const on = selected.has(item.id);
          return (
            <Pressable
              onPress={() => toggle(item)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              <View style={styles.flex}>
                <MediaRow item={item} />
              </View>
              <Ionicons
                name={on ? "checkmark-circle" : "ellipse-outline"}
                size={26}
                color={on ? colors.accent : colors.textMuted}
              />
            </Pressable>
          );
        }}
      />

      {selected.size > 0 ? (
        <View style={styles.bar}>
          <Text style={styles.barText}>{t("bulkAdd.selectedCount", { count: selected.size })}</Text>
          <Pressable onPress={() => setStep("apply")} style={styles.barButton}>
            <Text style={styles.barButtonText}>{t("bulkAdd.continue")}</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  top: { paddingHorizontal: 20, paddingTop: 100, gap: 10 },
  hint: { color: colors.textMuted, fontSize: 13 },
  spinner: { marginTop: 20 },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  list: { paddingHorizontal: 20, paddingBottom: 100 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  separator: { height: 1, backgroundColor: colors.border },
  bar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
  },
  barText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  barButton: { backgroundColor: colors.accentFill, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  barButtonText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  applyContent: { padding: 20, paddingTop: 100, gap: 10 },
  heading: { color: colors.text, fontSize: 24, fontFamily: fonts.display, marginBottom: 6 },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: "700", marginTop: 10 },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: {
    alignSelf: "flex-start",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  optionOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  ownedOn: { backgroundColor: colors.okFill, borderColor: colors.okFill },
  optionText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  optionTextOn: { color: colors.text },
  platforms: { marginTop: 4 },
  platform: { borderRadius: 8, backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 6 },
  platformText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  note: { color: colors.textMuted, fontSize: 12, marginTop: 14 },
  applyActions: { flexDirection: "row", gap: 10, marginTop: 12 },
});
