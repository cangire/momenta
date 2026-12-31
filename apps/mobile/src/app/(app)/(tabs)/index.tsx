import Ionicons from "@expo/vector-icons/Ionicons";
import { isSquareCover, type SearchResult } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { t } from "@/lib/i18n";
import { useMediaMenu, type MediaMenuTarget } from "@/components/media-menu";
import { PosterImage } from "@/components/poster-image";
import { DealsShelf } from "@/components/deals-shelf";
import { ContinueShelf } from "@/components/continue-shelf";
import { seasonYear } from "@/lib/year-summary";
import { FeedbackPromptCard } from "@/components/feedback-prompt-card";
import { IncomingRecommendations } from "@/components/incoming-recommendations";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { unreadNotificationCount } from "@/lib/notifications";
import { useTabRepress } from "@/lib/use-scroll-top";
import { rememberGroupInvite, takePendingGroupInvite } from "@/lib/group-invite";
import { useHiddenTypes } from "@/lib/content-types";
import { useNotSuggested } from "@/lib/not-suggested";
import { useOpenTime } from "@/lib/open-time";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";
import { genreLabel } from "@/lib/genres";

interface Shelf {
  key: string;
  title: string;
  items: SearchResult[];
}

export default function HomeScreen() {
  const { profile, session } = useAuth();
  const userId = session?.user.id;
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  useOpenTime("home", shelves !== null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [libraryCount, setLibraryCount] = useState<number | null>(null);
  const summaryYear = seasonYear();

  // Bildirimlerden dönünce rozet güncellensin.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      unreadNotificationCount()
        .then((n) => !cancelled && setUnread(n))
        .catch((e) => logError(e, "index.load"));
      // Grup davetiyle gelip giriş yapan önce gruba katılır; sevdiklerini seçme ekranı ana sayfaya dönünce açılır.
      const invited = takePendingGroupInvite().then((code) => {
        // Ekran bu arada kapandıysa davet kaybolmasın: bir sonraki açılışta yeniden denenir.
        if (code && cancelled) rememberGroupInvite(code);
        else if (code) router.push({ pathname: "/join/[code]", params: { code } });
        return !!code;
      });
      // Kütüphanesi neredeyse boş olana "Zevkini tanıyalım" kartı (yalnızca kendi kütüphanesi sayılır).
      if (userId) {
        supabase
          .from("user_library")
          .select("media_id", { count: "exact", head: true })
          .eq("user_id", userId)
          .then(async ({ count }) => {
            if (cancelled) return;
            setLibraryCount(count ?? 0);
            // Yeni kullanıcı: sevdiklerini seçme ekranı bir kez kendiliğinden açılır (sonra kart olarak durur).
            const key = `taste-prompted:${userId}`;
            if ((count ?? 0) === 0 && !(await invited) && !(await AsyncStorage.getItem(key))) {
              await AsyncStorage.setItem(key, "1");
              if (!cancelled) router.push({ pathname: "/taste", params: { first: "1" } });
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
    const { data, error } = await supabase.functions.invoke<{
      shelves: Shelf[];
    }>("home");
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

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);
  const { list: scroll } = useTabRepress(refresh);

  // Kapatılan türler (Ayarlar → İlgilendiğim türler) raflarda görünmez; boş kalan raf da kalkar.
  const hidden = useHiddenTypes();
  const unwanted = useNotSuggested();
  const media = useMediaMenu(undefined, { suggested: true });
  const visibleShelves = (shelves ?? [])
    .map((sh) => ({
      ...sh,
      items: sh.items.filter((i) => !hidden.has(i.type) && !unwanted.has(i.id)),
    }))
    .filter((sh) => sh.items.length > 0);

  // Selamlamada yalnızca ilk ad (uzun adlar kesilmesin).
  const name = (profile?.display_name ?? profile?.username ?? "").trim().split(/\s+/)[0];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        {...scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      >
        <View style={styles.topRow}>
          <Text style={[styles.greeting, styles.flex]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {name ? t("home.greetingName", { name }) : t("home.greeting")}
          </Text>
          <Link href="/calendar" asChild>
            <Pressable style={styles.bell} hitSlop={8} accessibilityLabel={t("home.calendar")}>
              <Ionicons name="calendar-outline" size={25} color={colors.text} />
            </Pressable>
          </Link>
          <Link href="/notifications" asChild>
            <Pressable style={styles.bell} hitSlop={8} accessibilityLabel={t("home.notifications")}>
              <Ionicons name="notifications-outline" size={26} color={colors.text} />
              {unread > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
                </View>
              ) : null}
            </Pressable>
          </Link>
        </View>
        <Text style={styles.subtitle}>{t("home.subtitle")}</Text>
        <Link href="/assistant" asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <View style={styles.askBar}>
              <Ionicons name="sparkles" size={18} color={colors.accent} />
              <Text style={styles.askText}>{t("home.ask")}</Text>
            </View>
          </Pressable>
        </Link>
        {/* En sık yapılan iş: devam edilenlerde bölüm işaretlemek (kütüphaneye gitmeden). */}
        {userId ? <ContinueShelf userId={userId} /> : null}
        {libraryCount !== null && libraryCount < 5 ? (
          <Link href="/taste" asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
              <View style={styles.tasteCard}>
                <Ionicons name="heart" size={22} color={colors.text} />
                <View style={styles.flex}>
                  <Text style={styles.tasteTitle}>{t("home.tasteTitle")}</Text>
                  <Text style={styles.tasteSub}>{t("home.tasteSub")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </View>
            </Pressable>
          </Link>
        ) : null}
        {/* Aralık ve 1–15 Ocak: yıl özeti kartı (kütüphanesinde bir şey olana). */}
        {summaryYear !== null && (libraryCount ?? 0) > 0 ? (
          <Link href={{ pathname: "/year-summary", params: { year: String(summaryYear) } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
              <View style={styles.yearCard} testID="year-summary-card">
                <Ionicons name="sparkles" size={22} color={colors.text} />
                <View style={styles.flex}>
                  <Text style={styles.tasteTitle}>{t("yearSummary.homeTitle", { year: summaryYear })}</Text>
                  <Text style={styles.tasteSub}>{t("yearSummary.homeSub")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </View>
            </Pressable>
          </Link>
        ) : null}
        <FeedbackPromptCard />
        <IncomingRecommendations />
        {/* Kısa yollar tek satırda. Reels, içerik dolana kadar Keşfet'te (Ara → Keşfet). */}
        <View style={styles.tiles}>
          <Tile href="/upcoming" icon="rocket-outline" title={t("home.upcoming")} sub={t("home.upcomingSub")} />
          <Tile
            href="/community"
            icon="color-palette-outline"
            title={t("home.community")}
            sub={t("home.communitySub")}
          />
        </View>
        <DealsShelf />

        {shelves === null && !error ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
        {error ? (
          <Pressable onPress={load} style={styles.errorBox}>
            <Text style={styles.muted}>{t("home.loadFailed")}</Text>
          </Pressable>
        ) : null}

        {visibleShelves.map((shelf) =>
          shelf.key.startsWith("articles") ? (
            <ArticleCorner key={shelf.key} shelf={shelf} />
          ) : (
            <PosterShelf key={shelf.key} shelf={shelf} onHold={media.open} />
          ),
        )}
      </ScrollView>
      {media.menu}
    </SafeAreaView>
  );
}

function Tile({
  href,
  icon,
  title,
  sub,
}: {
  href: "/upcoming" | "/community";
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
}) {
  return (
    // Link asChild + Pressable stil işlevi dış stili uygulamıyor: genişlik dıştaki View'da.
    <View style={styles.tileWrap}>
      <Link href={href} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
          <View style={styles.tile}>
            <Ionicons name={icon} size={24} color={colors.accent} />
            <Text style={styles.tileTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.tileSub} numberOfLines={1}>
              {sub}
            </Text>
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

function PosterShelf({ shelf, onHold }: { shelf: Shelf; onHold: (target: MediaMenuTarget) => void }) {
  // Müzikte kapaklar kare; alt satırda yıl yerine sanatçı.
  const square = isSquareCover(shelf.items[0]?.type);
  return (
    <View style={styles.shelf}>
      <Text style={styles.shelfTitle}>{shelf.title}</Text>
      <FlatList
        horizontal
        scrollsToTop={false}
        data={shelf.items}
        keyExtractor={(i) => i.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelfRow}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
            {/* Genişlik iç View'da: Link asChild ile Pressable'ın fonksiyon stili uygulanmıyor,
                uzun başlık kartı genişletip yanına boşluk açıyordu. */}
            <Pressable
              style={({ pressed }) => pressed && { opacity: 0.6 }}
              onLongPress={() => onHold({ id: item.id, type: item.type, title: item.title, ytKind: item.ytKind })}
              delayLongPress={350}
            >
              <View style={styles.card}>
                {item.posterUrl ? (
                  <PosterImage
                    source={item.posterUrl}
                    title={item.title}
                    type={item.type}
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
  const items = shelf.items.filter((a) => a.genres[0] === active).slice(0, 5);

  return (
    <View style={styles.shelf}>
      <View style={styles.cornerHeader}>
        <Ionicons name="school-outline" size={18} color={colors.accent} />
        <Text style={styles.shelfTitle}>{shelf.title}</Text>
      </View>
      <Text style={styles.cornerNote}>{t("home.articlesNote")}</Text>
      <View style={styles.subjects}>
        {subjects.map((s) => (
          <Pressable
            key={s}
            onPress={() => setSubject(s)}
            style={[styles.subjectChip, s === active && styles.subjectChipOn]}
          >
            <Text style={[styles.subjectText, s === active && styles.subjectTextOn]}>{genreLabel(s)}</Text>
          </Pressable>
        ))}
      </View>
      {items.map((a) => (
        <Link key={a.id} href={{ pathname: "/media/[id]", params: { id: a.id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <View style={[styles.article, styles.articleRow]}>
              <View style={styles.flex}>
                <Text style={styles.articleTitle} numberOfLines={3}>
                  {a.title}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {[a.originalTitle, a.year].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {a.posterUrl ? (
                <PosterImage
                  source={a.posterUrl}
                  title={a.title}
                  type={a.type}
                  style={styles.articleImage}
                  contentFit="cover"
                />
              ) : null}
            </View>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 16,
  },
  tileWrap: { flex: 1 },
  tile: {
    gap: 4,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    minHeight: 92,
  },
  tileTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 4,
  },
  tileSub: { color: colors.textMuted, fontSize: 12 },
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
    // Tek vurgu ana sayfadaki duruma özel kartta (yıl özeti / zevk); çubuk sakin kalır, simgesi vurgu renginde.
    borderWidth: 1,
    borderColor: colors.border,
  },
  askText: { color: colors.textSoft, fontSize: 15, fontWeight: "600" },
  // Yıl özeti kartı: zevk kartından ayrılsın diye sakin zemin.
  yearCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginTop: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  tasteCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginTop: 18,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.accentFill,
  },
  tasteTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  tasteSub: { color: colors.text, fontSize: 12, marginTop: 2 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 16,
  },
  flex: { flex: 1 },
  bell: { padding: 4 },
  badge: {
    position: "absolute",
    top: -2,
    right: -4,
    backgroundColor: colors.dangerFill,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
  greeting: {
    color: colors.text,
    fontSize: 28,
    fontFamily: fonts.display,
    paddingHorizontal: 20,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
    marginTop: 4,
    paddingHorizontal: 20,
  },
  spinner: { marginTop: 40 },
  errorBox: {
    margin: 20,
    padding: 16,
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
  muted: { color: colors.textMuted, fontSize: 14, textAlign: "center" },
  shelf: { marginTop: 26 },
  shelfTitle: {
    color: colors.text,
    fontSize: 19,
    fontFamily: fonts.display,
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  shelfRow: { paddingHorizontal: 20, gap: 12 },
  card: { width: 112 },
  poster: {
    width: 112,
    height: 168,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  posterSquare: { height: 112 },
  posterEmpty: {
    borderWidth: 1,
    borderColor: colors.border,
    padding: 8,
    justifyContent: "flex-end",
  },
  posterFallback: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  cardTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    marginTop: 6,
  },
  cardMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  cornerHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 20,
    gap: 0,
  },
  cornerNote: {
    color: colors.textMuted,
    fontSize: 12,
    paddingHorizontal: 20,
    marginTop: -6,
    marginBottom: 10,
  },
  article: {
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: 12,
    gap: 4,
  },
  subjects: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 20, marginBottom: 10 },
  subjectChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  subjectChipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  subjectText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  subjectTextOn: { color: colors.text },
  articleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  articleImage: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: colors.border,
  },
  articleTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21,
  },
});
