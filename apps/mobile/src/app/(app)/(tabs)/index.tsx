import Ionicons from "@expo/vector-icons/Ionicons";
import type { SearchResult } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

interface Shelf {
  key: string;
  title: string;
  items: SearchResult[];
}

export default function HomeScreen() {
  const { profile } = useAuth();
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const apply = useCallback((data: { shelves: Shelf[] } | null) => {
    setError(!data);
    if (data) setShelves(data.shelves);
  }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke<{ shelves: Shelf[] }>("home");
    apply(error ? null : data);
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    supabase.functions
      .invoke<{ shelves: Shelf[] }>("home")
      .then(({ data, error }) => !cancelled && apply(error ? null : data));
    return () => {
      cancelled = true;
    };
  }, [apply]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const name = profile?.display_name ?? profile?.username;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      >
        <Text style={styles.greeting}>Merhaba{name ? `, ${name}` : ""}</Text>
        <Text style={styles.subtitle}>Bugün ne izlesek, oynasak, okusak?</Text>

        {shelves === null && !error ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
        {error ? (
          <Pressable onPress={load} style={styles.errorBox}>
            <Text style={styles.muted}>Vitrin yüklenemedi. Tekrar denemek için dokun.</Text>
          </Pressable>
        ) : null}

        {(shelves ?? []).map((shelf) =>
          shelf.key === "articles" ? (
            <ArticleCorner key={shelf.key} shelf={shelf} />
          ) : (
            <PosterShelf key={shelf.key} shelf={shelf} />
          ),
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PosterShelf({ shelf }: { shelf: Shelf }) {
  return (
    <View style={styles.shelf}>
      <Text style={styles.shelfTitle}>{shelf.title}</Text>
      <FlatList
        horizontal
        data={shelf.items}
        keyExtractor={(i) => i.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelfRow}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
            <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.6 }]}>
              {item.posterUrl ? (
                <Image source={item.posterUrl} style={styles.poster} contentFit="cover" transition={150} />
              ) : (
                <View style={[styles.poster, styles.posterEmpty]}>
                  <Text style={styles.posterFallback} numberOfLines={4}>
                    {item.title}
                  </Text>
                </View>
              )}
              <Text style={styles.cardTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.cardMeta}>
                {[item.year, item.voteAverage ? `★ ${item.voteAverage.toFixed(1)}` : null].filter(Boolean).join(" · ")}
              </Text>
            </Pressable>
          </Link>
        )}
      />
    </View>
  );
}

/** Makale köşesi: posteri olmayan içerikler için kart listesi. */
function ArticleCorner({ shelf }: { shelf: Shelf }) {
  return (
    <View style={styles.shelf}>
      <View style={styles.cornerHeader}>
        <Ionicons name="school-outline" size={18} color={colors.accent} />
        <Text style={styles.shelfTitle}>{shelf.title}</Text>
      </View>
      <Text style={styles.cornerNote}>Türkiye&apos;den son bir yılın en çok atıf alan makaleleri</Text>
      {shelf.items.slice(0, 6).map((a) => (
        <Link key={a.id} href={{ pathname: "/media/[id]", params: { id: a.id } }} asChild>
          <Pressable style={({ pressed }) => [styles.article, pressed && { opacity: 0.6 }]}>
            {a.genres[0] ? <Text style={styles.subject}>{a.genres[0]}</Text> : null}
            <Text style={styles.articleTitle} numberOfLines={3}>
              {a.title}
            </Text>
            <Text style={styles.cardMeta} numberOfLines={1}>
              {[a.originalTitle, a.year, a.voteCount ? `${a.voteCount} atıf` : null].filter(Boolean).join(" · ")}
            </Text>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingVertical: 16, paddingBottom: 40 },
  greeting: { color: colors.text, fontSize: 28, fontWeight: "800", paddingHorizontal: 20 },
  subtitle: { color: colors.textMuted, fontSize: 15, marginTop: 4, paddingHorizontal: 20 },
  spinner: { marginTop: 40 },
  errorBox: { margin: 20, padding: 16, backgroundColor: colors.surface, borderRadius: 12 },
  muted: { color: colors.textMuted, fontSize: 14, textAlign: "center" },
  shelf: { marginTop: 26 },
  shelfTitle: { color: colors.text, fontSize: 19, fontWeight: "800", paddingHorizontal: 20, marginBottom: 10 },
  shelfRow: { paddingHorizontal: 20, gap: 12 },
  card: { width: 112 },
  poster: { width: 112, height: 168, borderRadius: 10, backgroundColor: colors.surface },
  posterEmpty: { borderWidth: 1, borderColor: colors.border, padding: 8, justifyContent: "flex-end" },
  posterFallback: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  cardTitle: { color: colors.text, fontSize: 13, fontWeight: "600", marginTop: 6 },
  cardMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  cornerHeader: { flexDirection: "row", alignItems: "center", paddingLeft: 20, gap: 0 },
  cornerNote: { color: colors.textMuted, fontSize: 12, paddingHorizontal: 20, marginTop: -6, marginBottom: 10 },
  article: {
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: 12,
    gap: 4,
  },
  subject: { color: colors.accent, fontSize: 12, fontWeight: "700" },
  articleTitle: { color: colors.text, fontSize: 15, fontWeight: "700", lineHeight: 21 },
});
