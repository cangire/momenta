import Ionicons from "@expo/vector-icons/Ionicons";
import { isSquareCover, type SearchResult } from "@momenta/shared";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { logError } from "@/lib/report-error";
import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { DealsShelf } from "@/components/deals-shelf";
import { ContinueShelf } from "@/components/continue-shelf";
import { seasonYear } from "@/lib/year-summary";
import { FeedbackPromptCard } from "@/components/feedback-prompt-card";
import { IncomingRecommendations } from "@/components/incoming-recommendations";
import { FallbackCover } from "@/components/fallback-cover";
import { HERO_HEIGHT, TonightHero } from "@/components/tonight-hero";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { unreadNotificationCount } from "@/lib/notifications";
import { useHiddenTypes } from "@/lib/content-types";
import { supabase } from "@/lib/supabase";
import { tonightPicks } from "@/lib/tonight";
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
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [libraryCount, setLibraryCount] = useState<number | null>(null);
  const summaryYear = seasonYear();
  const insets = useSafeAreaInsets();
  // Büyük kapak yukarı kayınca durum çubuğunun arkası dolar (yazılar üst üste binmesin).
  const [pastHero, setPastHero] = useState(false);

  // Bildirimlerden dönünce rozet güncellensin.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      unreadNotificationCount()
        .then((n) => !cancelled && setUnread(n))
        .catch((e) => logError(e, "index.load"));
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

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // Kapatılan türler (Ayarlar → İlgilendiğim türler) raflarda görünmez; boş kalan raf da kalkar.
  const hidden = useHiddenTypes();
  const visibleShelves = (shelves ?? [])
    .map((sh) => ({
      ...sh,
      items: sh.items.filter((i) => !hidden.has(i.type)),
    }))
    .filter((sh) => sh.items.length > 0);

  // Günün içeriği: raflar gelince belirir; aday yoksa (ör. bütün görsel türler kapalı) selamlama kalır.
  const picks = tonightPicks(visibleShelves, hidden, new Date());
  const hero = !!userId && picks.length > 0;
  // İlk yüklemede kapağın yeri ayrılır, içerik aşağı zıplamasın.
  const heroPending = shelves === null && !error;

  // Selamlamada yalnızca ilk ad (uzun adlar kesilmesin).
  const name = (profile?.display_name ?? profile?.username ?? "")
    .trim()
    .split(/\s+/)[0];

  const icons = (
    <>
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
    </>
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const past = !hero || e.nativeEvent.contentOffset.y > HERO_HEIGHT - 160;
          if (past !== pastHero) setPastHero(past);
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.accent}
            progressViewOffset={insets.top}
          />
        }
      >
        {hero && userId ? (
          <View>
            <TonightHero picks={picks} userId={userId} />
            <View style={[styles.heroIcons, { top: insets.top + 8 }]}>{icons}</View>
          </View>
        ) : heroPending ? (
          <View style={styles.heroPending}>
            <ActivityIndicator color={colors.accent} />
            <View style={[styles.heroIcons, { top: insets.top + 8 }]}>{icons}</View>
          </View>
        ) : (
          <View style={{ paddingTop: insets.top + 16 }}>
            <View style={styles.topRow}>
              <Text
                style={[styles.greeting, styles.flex]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {name ? t("home.greetingName", { name }) : t("home.greeting")}
              </Text>
              {icons}
            </View>
            <Text style={styles.subtitle}>{t("home.subtitle")}</Text>
          </View>
        )}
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
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.text}
                />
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
          <Tile
            href="/upcoming"
            icon="rocket-outline"
            title={t("home.upcoming")}
            sub={t("home.upcomingSub")}
          />
          <Tile
            href="/community"
            icon="color-palette-outline"
            title={t("home.community")}
            sub={t("home.communitySub")}
          />
        </View>
        <DealsShelf />

        {error ? (
          <Pressable onPress={load} style={styles.errorBox}>
            <Text style={styles.muted}>{t("home.loadFailed")}</Text>
          </Pressable>
        ) : null}

        {visibleShelves.map((shelf) =>
          shelf.key.startsWith("articles") ? (
            <ArticleCorner key={shelf.key} shelf={shelf} />
          ) : (
            <PosterShelf key={shelf.key} shelf={shelf} />
          ),
        )}
      </ScrollView>
      {pastHero || (!hero && !heroPending) ? <View style={[styles.statusBar, { height: insets.top }]} /> : null}
    </View>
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
            <Ionicons
              name={icon}
              size={24}
              color={colors.accent}
            />
            <Text style={styles.tileTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text
              style={styles.tileSub}
              numberOfLines={1}
            >
              {sub}
            </Text>
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

function PosterShelf({ shelf }: { shelf: Shelf }) {
  // Müzikte kapaklar kare; alt satırda yıl yerine sanatçı.
  const square = isSquareCover(shelf.items[0]?.type);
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
          <Link
            href={{ pathname: "/media/[id]", params: { id: item.id } }}
            asChild
          >
            {/* Genişlik iç View'da: Link asChild ile Pressable'ın fonksiyon stili uygulanmıyor,
                uzun başlık kartı genişletip yanına boşluk açıyordu. */}
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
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
                    : [
                        item.year,
                        item.voteAverage
                          ? `★ ${item.voteAverage.toFixed(1)}`
                          : null,
                      ]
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
  const subjects = [
    ...new Set(shelf.items.map((a) => a.genres[0]).filter(Boolean)),
  ];
  const [subject, setSubject] = useState<string | null>(null);
  const active =
    subject && subjects.includes(subject) ? subject : (subjects[0] ?? null);
  const items = shelf.items.filter((a) => a.genres[0] === active).slice(0, 5);

  return (
    <View style={styles.shelf}>
      <View style={styles.cornerHeader}>
        <Ionicons name="school-outline" size={18} color={colors.accent} />
        <Text style={styles.shelfTitle}>{shelf.title}</Text>
      </View>
      <Text style={styles.cornerNote}>{t("home.articlesNote")}</Text>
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
            <Text
              style={[styles.subjectText, s === active && styles.subjectTextOn]}
            >
              {genreLabel(s)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {items.map((a) => (
        <Link
          key={a.id}
          href={{ pathname: "/media/[id]", params: { id: a.id } }}
          asChild
        >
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
  content: { paddingBottom: 40 },
  heroPending: { height: HERO_HEIGHT, alignItems: "center", justifyContent: "center" },
  heroIcons: { position: "absolute", right: 16, flexDirection: "row", gap: 10 },
  statusBar: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colors.bg },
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
  tasteSub: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 },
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
  subjectScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 10 },
  subjects: { gap: 8, paddingHorizontal: 20 },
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
