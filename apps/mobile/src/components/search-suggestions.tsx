import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { useHiddenTypes } from "@/lib/content-types";
import { t } from "@/lib/i18n";
import { searchCompletions } from "@/lib/search-completions";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";
import { mediaTypeLabels } from "@/lib/labels";

// Web'de fareyle basınca kutu odağı kaybeder ve panel, tıklama işlenmeden kapanırdı: odak kutuda kalsın.
// (Telefonda karşılığı yok; React Native bu özelliği yok sayar.)
const keepFocus = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() };

interface Suggestion {
  id: string;
  type: MediaType;
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
}

/**
 * Yazarken katalogdan hızlı öneriler. Üstte aramayı tamamlayan satırlar ("yüzük" → "Yüzüklerin Efendisi"): dokununca
 * kutuya yazılır ve bütün sonuçlar listelenir (`onComplete`). Altta tek tek eserler: dokununca sayfası açılır.
 * Tam arama ayrıca çalışır; bu liste yalnızca kutu odaktayken görünür.
 */
export function SearchSuggestions({
  query,
  visible,
  onPick,
  onComplete,
}: {
  query: string;
  visible: boolean;
  onPick: () => void;
  onComplete: (query: string) => void;
}) {
  const hidden = useHiddenTypes();
  const q = useDebounced(query.trim(), 150);
  const [state, setState] = useState<{ q: string; items: Suggestion[] } | null>(null);

  useEffect(() => {
    if (q.length < 2) return;
    let cancelled = false;
    supabase
      .rpc("suggest_media", { q, max_results: 20 })
      .then(({ data }) => !cancelled && setState({ q, items: (data as Suggestion[] | null) ?? [] }));
    return () => {
      cancelled = true;
    };
  }, [q]);

  const found = (state && state.q === q && q.length >= 2 ? state.items : []).filter((s) => !hidden.has(s.type));
  if (!visible || found.length === 0) return null;
  const completions = searchCompletions(
    q,
    found.map((s) => [s.title, s.original_title].filter((x): x is string => !!x)),
  );
  // Klavye açıkken panel ekrana sığsın: tamamlama varsa daha az eser.
  const items = found.slice(0, completions.length > 0 ? 3 : 5);
  const complete = (text: string) => {
    Keyboard.dismiss();
    onComplete(text);
  };

  return (
    <View style={styles.panel} {...keepFocus}>
      {completions.map((c) => (
        <Pressable
          key={c}
          onPress={() => complete(c)}
          accessibilityRole="button"
          accessibilityLabel={t("search.completeA11y", { query: c })}
          style={({ pressed }) => [styles.row, styles.complete, pressed && styles.pressed]}
        >
          <Ionicons name="search" size={16} color={colors.accent} />
          <Text style={[styles.title, styles.flex]} numberOfLines={1}>
            {c}
          </Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => complete(q)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.row, styles.complete, pressed && styles.pressed]}
      >
        <Ionicons name="list" size={16} color={colors.accent} />
        <Text style={[styles.all, styles.flex]} numberOfLines={1}>
          {t("search.allFor", { query: q })}
        </Text>
      </Pressable>
      <View style={styles.line} />
      {items.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => {
            Keyboard.dismiss();
            onPick();
            router.push({ pathname: "/media/[id]", params: { id: s.id } });
          }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {s.poster_url ? (
            <Image source={s.poster_url} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={styles.thumb} />
          )}
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={1}>
              {s.title}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {[mediaTypeLabels()[s.type], s.year, s.original_title !== s.title ? s.original_title : null]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 4,
    zIndex: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 4,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 7 },
  complete: { minHeight: 42, paddingHorizontal: 14 },
  all: { color: colors.textSoft, fontSize: 14, fontWeight: "600" },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 4 },
  pressed: { backgroundColor: colors.border },
  thumb: { width: 30, height: 44, borderRadius: 4, backgroundColor: colors.border },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: "600" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
});
