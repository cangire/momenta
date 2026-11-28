import Ionicons from "@expo/vector-icons/Ionicons";
import type { SearchResult } from "@momenta/shared";
import { Image } from "expo-image";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DealsShelf } from "@/components/deals-shelf";
import { IncomingRecommendations } from "@/components/incoming-recommendations";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { unreadNotificationCount } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

interface Shelf {
  key: string;
  title: string;
  items: SearchResult[];
}

export default function HomeScreen() {
  const { profile, session } = useAuth();
  const userId = session?.user.id;
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [libraryCount, setLibraryCount] = useState<number | null>(null);

  // Bildirimlerden dönünce rozet güncellensin.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      unreadNotificationCount()
        .then((n) => !cancelled && setUnread(n))
        .catch(() => {});
      // Kütüphanesi neredeyse boş olana "Zevkini tanıyalım" kartı (yalnızca kendi kütüphanesi sayılır).
      if (userId) {
        supabase
          .from("user_library")
          .select("media_id", { count: "exact", head: true })
          .eq("user_id", userId)
          .then(async ({ count }) => {
            if (cancelled) return;
            setLibraryCount(count ?? 0);
            // Yeni kullanıcı: zevk seçimi bir kez kendiliğinden açılır (sonra kart olarak durur).
            const key = `taste-prompted:${userId}`;
            if ((count ?? 0) === 0 && !(await AsyncStorage.getItem(key))) {
              await AsyncStorage.setItem(key, "1");
              if (!cancelled) router.push("/taste");
            }
          });
      }
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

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
        <View style={styles.topRow}>
          <Text style={[styles.greeting, styles.flex]} numberOfLines={1}>
            Merhaba{name ? `, ${name}` : ""}
          </Text>
          <Link href="/calendar" asChild>
            <Pressable style={styles.bell} hitSlop={8} accessibilityLabel="Takvim">
              <Ionicons name="calendar-outline" size={25} color={colors.text} />
            </Pressable>
          </Link>
          <Link href="/guide" asChild>
            <Pressable style={styles.bell} hitSlop={8} accessibilityLabel="Kullanım rehberi">
              <Ionicons name="help-circle-outline" size={26} color={colors.text} />
            </Pressable>
          </Link>
          <Link href="/notifications" asChild>
            <Pressable style={styles.bell} hitSlop={8} accessibilityLabel="Bildirimler">
              <Ionicons name="notifications-outline" size={26} color={colors.text} />
              {unread > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
                </View>
              ) : null}
            </Pressable>
          </Link>
        </View>
        <Text style={styles.subtitle}>Bugün ne izlesek, oynasak, okusak, dinlesek?</Text>
        <Link href="/assistant" asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <View style={styles.askBar}>
              <Ionicons name="sparkles" size={18} color={colors.accent} />
              <Text style={styles.askText}>Bu akşam ne izlesem? Asistana sor…</Text>
            </View>
          </Pressable>
        </Link>
        {libraryCount !== null && libraryCount < 5 ? (
          <Link href="/taste" asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
              <View style={styles.tasteCard}>
                <Ionicons name="heart" size={22} color={colors.text} />
                <View style={styles.flex}>
                  <Text style={styles.tasteTitle}>Zevkini tanıyalım</Text>
                  <Text style={styles.tasteSub}>Sevdiğin birkaç film, dizi, oyun seç; öneriler sana göre olsun.</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </View>
            </Pressable>
          </Link>
        ) : null}
        <IncomingRecommendations />
        <Link href="/reels" asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <View style={[styles.upcomingCard, styles.reelsCard]}>
              <Ionicons name="play-circle" size={24} color={colors.text} />
              <View style={styles.flex}>
                <Text style={styles.upcomingTitle}>Reels</Text>
                <Text style={styles.reelsSub}>
                  Fragmanlar ve tanıtımlar; beğendiğini arkadaşına ya da grubuna gönder.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </View>
          </Pressable>
        </Link>
        <Link href="/upcoming" asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <View style={styles.upcomingCard}>
              <Ionicons name="rocket-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.upcomingTitle}>Yakında gelecekler</Text>
                <Text style={styles.upcomingSub}>
                  Beklenen filmler, diziler, animeler, oyunlar; ekle, çıkınca haber verelim.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Pressable>
        </Link>
        <Link href="/community" asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <View style={[styles.upcomingCard, styles.communityCard]}>
              <Ionicons name="color-palette-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.upcomingTitle}>Sizden gelenler</Text>
                <Text style={styles.upcomingSub}>
                  Kullanıcıların kısa filmleri, oyunları, müzikleri, makaleleri, GIF ve memeleri.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Pressable>
        </Link>
        <DealsShelf />

        {shelves === null && !error ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
        {error ? (
          <Pressable onPress={load} style={styles.errorBox}>
            <Text style={styles.muted}>Vitrin yüklenemedi. Tekrar denemek için dokun.</Text>
          </Pressable>
        ) : null}

        {(shelves ?? []).map((shelf) =>
          shelf.key.startsWith("articles") ? (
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
  // Müzikte kapaklar kare; alt satırda yıl yerine sanatçı.
  const square = shelf.items[0]?.type === "music" || shelf.items[0]?.type === "podcast";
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
            {/* Genişlik iç View'da: Link asChild ile Pressable'ın fonksiyon stili uygulanmıyor,
                uzun başlık kartı genişletip yanına boşluk açıyordu. */}
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <View style={styles.card}>
                {item.posterUrl ? (
                  <Image
                    source={item.posterUrl}
                    style={[styles.poster, square && styles.posterSquare]}
                    contentFit="cover"
                    transition={150}
                  />
                ) : (
                  <FallbackCover
                    title={item.title}
                    type={item.type}
                    subtitle={item.originalTitle}
                    width={112}
                    height={square ? 112 : 168}
                  />
                )}
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {square
                    ? item.originalTitle
                    : [item.year, item.voteAverage ? `★ ${item.voteAverage.toFixed(1)}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                </Text>
              </View>
            </Pressable>
          </Link>
        )}
      />
    </View>
  );
}

/** Makale köşesi: konu çipleri + seçili konudan 3 güncel makale (atıf sırasına göre değil). */
function ArticleCorner({ shelf }: { shelf: Shelf }) {
  const subjects = [...new Set(shelf.items.map((a) => a.genres[0]).filter(Boolean))];
  const [subject, setSubject] = useState<string | null>(null);
  const active = subject && subjects.includes(subject) ? subject : (subjects[0] ?? null);
  const items = shelf.items.filter((a) => a.genres[0] === active).slice(0, 3);

  return (
    <View style={styles.shelf}>
      <View style={styles.cornerHeader}>
        <Ionicons name="school-outline" size={18} color={colors.accent} />
        <Text style={styles.shelfTitle}>{shelf.title}</Text>
      </View>
      <Text style={styles.cornerNote}>Türkiye&apos;den yeni makaleler, konu konu</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.subjectScroll}
        contentContainerStyle={styles.subjects}
      >
        {subjects.map((s) => (
          <Pressable
            key={s}
            onPress={() => setSubject(s)}
            style={[styles.subjectChip, s === active && styles.subjectChipOn]}
          >
            <Text style={[styles.subjectText, s === active && styles.subjectTextOn]}>{s}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {items.map((a) => (
        <Link key={a.id} href={{ pathname: "/media/[id]", params: { id: a.id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <View style={styles.article}>
              <Text style={styles.articleTitle} numberOfLines={3}>
                {a.title}
              </Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {[a.originalTitle, a.year].filter(Boolean).join(" · ")}
              </Text>
            </View>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  upcomingCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginTop: 18,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  communityCard: { marginTop: 10 },
  reelsCard: { backgroundColor: colors.accent },
  reelsSub: { color: colors.text, fontSize: 13, marginTop: 2, opacity: 0.9 },
  upcomingTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  upcomingSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingVertical: 16, paddingBottom: 40 },
  askBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    marginTop: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  askText: { color: colors.textSoft, fontSize: 15, fontWeight: "600" },
  tasteCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginTop: 18,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.accent,
  },
  tasteTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  tasteSub: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 16 },
  flex: { flex: 1 },
  bell: { padding: 4 },
  badge: {
    position: "absolute",
    top: -2,
    right: -4,
    backgroundColor: colors.danger,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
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
  posterSquare: { height: 112 },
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
  subjectScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 10 },
  subjects: { gap: 8, paddingHorizontal: 20 },
  subjectChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  subjectChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  subjectText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  subjectTextOn: { color: colors.text },
  articleTitle: { color: colors.text, fontSize: 15, fontWeight: "700", lineHeight: 21 },
});
