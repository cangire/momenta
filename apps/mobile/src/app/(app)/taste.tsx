import Ionicons from "@expo/vector-icons/Ionicons";
import type { SearchResult } from "@momenta/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { importLibraryEntries } from "@/lib/library";
import { supabase } from "@/lib/supabase";

interface Shelf {
  key: string;
  title: string;
  items: SearchResult[];
}

const TITLES: Record<string, string> = {
  movies: "Filmler",
  tv: "Diziler",
  anime: "Animeler",
  games: "Oyunlar",
  books: "Kitaplar",
  music: "Müzik",
  podcasts: "Podcastler",
};

/**
 * Zevkini tanıyalım: popüler içeriklerden sevdiklerini seç; "sevdim" (bitti, 9/10) olarak eklenir ve
 * "Bunlar ilgini çekebilir" önerileri ilk günden kişiselleşir.
 */
export default function TasteScreen() {
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.functions.invoke<{ shelves: Shelf[] }>("home").then(({ data }) => {
      if (cancelled) return;
      setShelves((data?.shelves ?? []).filter((s) => TITLES[s.key]));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await importLibraryEntries([...picked].map((mediaId) => ({ mediaId, status: "completed", rating: 9 })));
      router.replace("/search");
    } catch {
      setError("Kaydedilemedi, tekrar dene.");
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>
          Hoş geldin! Sevdiğin film, dizi, anime, oyun, kitap ve müziklere dokun. Ne kadar çok seçersen öneriler ve Akış
          o kadar sana göre olur. Sonra istediğin zaman değiştirebilirsin.
        </Text>
        {shelves === null ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
        {(shelves ?? []).map((s) => (
          <View key={s.key} style={styles.block}>
            <Text style={styles.section}>{TITLES[s.key]}</Text>
            <View style={styles.grid}>
              {s.items.slice(0, 9).map((item) => {
                const on = picked.has(item.id);
                const square = item.type === "music" || item.type === "podcast";
                return (
                  <Pressable key={item.id} onPress={() => toggle(item.id)} style={styles.cell}>
                    <View>
                      {item.posterUrl ? (
                        <PosterImage
                          source={item.posterUrl}
                          title={item.title}
                          type={item.type}
                          style={[styles.poster, square && styles.square, on && styles.posterOn]}
                          contentFit="cover"
                        />
                      ) : (
                        <FallbackCover title={item.title} type={item.type} width={100} height={square ? 100 : 150} />
                      )}
                      {on ? (
                        <View style={styles.check}>
                          <Ionicons name="heart" size={18} color={colors.text} />
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button
          title={picked.size ? `${picked.size} sevdiğimi kaydet` : "En az birkaç tane seç"}
          onPress={save}
          loading={saving}
        />
        <Pressable onPress={() => router.back()} style={styles.skip} hitSlop={8}>
          <Text style={styles.skipText}>Şimdilik geç</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 30 },
  lead: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  spinner: { marginTop: 30 },
  block: { marginTop: 18 },
  section: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: 100 },
  poster: { width: 100, height: 150, borderRadius: 10, backgroundColor: colors.surface },
  square: { height: 100 },
  posterOn: { opacity: 0.55 },
  check: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 12, fontWeight: "600", marginTop: 4 },
  skip: { alignSelf: "center", padding: 4 },
  skipText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
