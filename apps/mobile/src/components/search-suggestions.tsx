import { type MediaType } from "@momenta/shared";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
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
 * Yazarken katalogdan hızlı öneriler ("yüzük" → Yüzüklerin Efendisi).
 * Tam arama ayrıca çalışır; bu liste yalnızca kutu odaktayken görünür.
 */
export function SearchSuggestions({ query, visible, onPick }: { query: string; visible: boolean; onPick: () => void }) {
  const q = useDebounced(query.trim(), 150);
  const [state, setState] = useState<{ q: string; items: Suggestion[] } | null>(null);

  useEffect(() => {
    if (q.length < 2) return;
    let cancelled = false;
    supabase
      .rpc("suggest_media", { q, max_results: 6 })
      .then(({ data }) => !cancelled && setState({ q, items: (data as Suggestion[] | null) ?? [] }));
    return () => {
      cancelled = true;
    };
  }, [q]);

  const items = state && state.q === q && q.length >= 2 ? state.items : [];
  if (!visible || items.length === 0) return null;

  return (
    <View style={styles.panel} {...keepFocus}>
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
  pressed: { backgroundColor: colors.border },
  thumb: { width: 30, height: 44, borderRadius: 4, backgroundColor: colors.border },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: "600" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
});
