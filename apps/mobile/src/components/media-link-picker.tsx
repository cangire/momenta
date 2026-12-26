import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { type MediaType, type SearchResult } from "@momenta/shared";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PosterImage } from "@/components/poster-image";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { supabase } from "@/lib/supabase";
import { mediaTypeLabels } from "@/lib/labels";
import { t } from "@/lib/i18n";

/**
 * Memeyi bir içeriğe bağla (isteğe bağlı): ör. filmden kesitse o film. Bağlanan meme içeriğin sayfasında da görünür;
 * yapay zekâ denetimi içerikle ilgisini kontrol eder.
 */
export function MediaLinkPicker({
  value,
  onChange,
  hint,
}: {
  value: SearchResult | null;
  onChange: (m: SearchResult | null) => void;
  /** Düğmenin altındaki açıklama (varsayılan: meme için). */
  hint?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {value ? (
        <View style={styles.linked}>
          {value.posterUrl ? (
            <PosterImage
              source={value.posterUrl}
              title={value.title}
              type={value.type}
              style={styles.poster}
              contentFit="cover"
            />
          ) : (
            <View style={styles.poster} />
          )}
          <View style={styles.flex}>
            <Text style={styles.label}>{t("mediaLink.linked")}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {value.title}
            </Text>
          </View>
          <Pressable onPress={() => setOpen(true)} hitSlop={8}>
            <Text style={styles.link}>{t("mediaLink.change")}</Text>
          </Pressable>
          <Pressable onPress={() => onChange(null)} hitSlop={8} accessibilityLabel={t("mediaLink.unlink")}>
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setOpen(true)} style={styles.button}>
          <Ionicons name="link-outline" size={18} color={colors.accent} />
          <View style={styles.flex}>
            <Text style={styles.buttonText}>{t("mediaLink.link")}</Text>
            <Text style={styles.hint}>{hint ?? t("mediaLink.hint")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      )}
      {open ? (
        <MediaSearchSheet
          onClose={() => setOpen(false)}
          onPick={(m) => {
            onChange(m);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

/**
 * İçerik arama penceresi. `picked` verilirse çoklu seçim kipindedir: seçilenler işaretlenir, pencere açık kalır
 * (listeye birden çok içerik eklemek için).
 */
export function MediaSearchSheet({
  onClose,
  onPick,
  picked,
  title = t("mediaLink.link"),
  types,
  toggle,
}: {
  onClose: () => void;
  onPick: (m: SearchResult) => void;
  picked?: Set<string>;
  title?: string;
  /** Verilirse yalnızca bu türler aranır (daha az kaynak, daha hızlı). */
  types?: MediaType[];
  /** Arama kutusunun altında aç / kapat seçeneği (ör. yalnızca müzik). */
  toggle?: { label: string; value: boolean; onChange: (v: boolean) => void };
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ q: string; items: SearchResult[] } | null>(null);
  const q = query.trim();
  const items = result?.q === q ? result.items : null;

  const typeKey = types?.join(",") ?? "";

  useEffect(() => {
    if (q.length < 2) return;
    let cancelled = false;
    const only = typeKey ? typeKey.split(",") : null;
    const timer = setTimeout(() => {
      supabase.functions
        .invoke<{ results: SearchResult[] }>("search", {
          body: only ? { query: q, types: only } : { query: q },
        })
        .then(
          ({ data }) =>
            !cancelled &&
            setResult({
              q,
              items: (data?.results ?? []).filter(
                (r) => !only || only.includes(r.type) || (!!r.animeKind && only.includes(r.animeKind)),
              ),
            }),
        )
        .catch(() => !cancelled && setResult({ q, items: [] }));
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, typeKey]);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            {picked ? (
              <Text style={styles.done}>{t("common.done")}</Text>
            ) : (
              <Ionicons name="close" size={26} color={colors.text} />
            )}
          </Pressable>
        </View>
        <TextInput
          style={styles.input}
          placeholder={types ? types.map((x) => mediaTypeLabels()[x]).join(", ") : t("mediaLink.searchPlaceholder")}
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoFocus
          returnKeyType="search"
        />
        {toggle ? (
          <Pressable
            onPress={() => toggle.onChange(!toggle.value)}
            style={styles.toggle}
            hitSlop={6}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: toggle.value }}
          >
            <Ionicons
              name={toggle.value ? "checkbox" : "square-outline"}
              size={20}
              color={toggle.value ? colors.accent : colors.textMuted}
            />
            <Text style={styles.toggleText}>{toggle.label}</Text>
          </Pressable>
        ) : null}
        <FlatList
          {...listPerfClip}
          data={items ?? []}
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            q.length >= 2 && items === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : q.length >= 2 ? (
              <Text style={styles.empty}>{types ? t("mediaLink.noResultsInTypes") : t("mediaLink.noResults")}</Text>
            ) : undefined
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => onPick(item)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              {item.posterUrl ? (
                <PosterImage
                  source={item.posterUrl}
                  title={item.title}
                  type={item.type}
                  style={styles.poster}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.poster} />
              )}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.hint}>
                  {/* Müzikte originalTitle sanatçının adı: aynı adlı şarkılar ancak böyle ayırt edilir. */}
                  {item.type === "music" && item.originalTitle ? item.originalTitle : mediaTypeLabels()[item.type]}
                  {item.year ? ` · ${item.year}` : ""}
                </Text>
              </View>
              {picked ? (
                <Ionicons
                  name={picked.has(item.id) ? "checkmark-circle" : "add-circle-outline"}
                  size={24}
                  color={picked.has(item.id) ? colors.accent : colors.textMuted}
                />
              ) : null}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  linked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  poster: { width: 34, height: 50, borderRadius: 4, backgroundColor: colors.border },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  link: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  done: { color: colors.accent, fontSize: 16, fontWeight: "800" },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  sheetTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  input: {
    marginHorizontal: 16,
    color: colors.text,
    fontSize: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginTop: 10 },
  toggleText: { color: colors.textSoft, fontSize: 14, fontWeight: "600" },
  list: { padding: 16, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 30 },
});
