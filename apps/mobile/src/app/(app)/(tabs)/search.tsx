import type { SearchResult } from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query.trim());
  // Sonuç, hangi aramaya ait olduğuyla birlikte tutulur; böylece "yükleniyor"
  // durumu ayrı bir state olmadan türetilir.
  const [response, setResponse] = useState<{
    query: string;
    results: SearchResult[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (debounced.length < 2) return;
    // Yeni arama başlarsa eski isteğin sonucu ekranı ezmesin.
    let cancelled = false;
    supabase.functions
      .invoke<{ results: SearchResult[] }>("search", { body: { query: debounced } })
      .then(({ data, error }) => {
        if (cancelled) return;
        setResponse(
          error || !data
            ? { query: debounced, results: [], error: "Arama yapılamadı, tekrar dene." }
            : { query: debounced, results: data.results, error: null },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const active = debounced.length >= 2;
  const current = active && response?.query === debounced ? response : null;
  const loading = active && current === null;
  const results = current?.results ?? [];
  const error = current?.error ?? null;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <Text style={styles.heading}>Ara</Text>
      <TextField
        placeholder="Film, dizi, anime ara…"
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {loading ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
      {error ? <Text style={styles.message}>{error}</Text> : null}
      {current && !error && results.length === 0 ? (
        <Text style={styles.message}>Sonuç bulunamadı.</Text>
      ) : null}
      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <MediaRow item={item} />
            </Pressable>
          </Link>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListFooterComponent={
          results.length > 0 ? (
            <Text style={styles.attribution}>
              Film ve dizi verileri TMDB&apos;den alınmaktadır. Bu ürün TMDB API&apos;sini kullanır ancak
              TMDB tarafından onaylanmamış veya sertifikalandırılmamıştır.
            </Text>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  heading: { color: colors.text, fontSize: 28, fontWeight: "800", marginTop: 8, marginBottom: 16 },
  spinner: { marginTop: 24 },
  message: { color: colors.textMuted, fontSize: 15, marginTop: 24, textAlign: "center" },
  list: { paddingVertical: 12 },
  separator: { height: 1, backgroundColor: colors.border },
  attribution: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 20, textAlign: "center" },
});
