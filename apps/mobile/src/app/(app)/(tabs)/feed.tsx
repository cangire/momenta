import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { threadTitle, type FeedItem, type UserSummary } from "@momenta/shared";
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useOpenTime } from "@/lib/open-time";
import { logError } from "@/lib/report-error";
import { klipyAvailable } from "@/lib/klipy";
import { t } from "@/lib/i18n";
import { TextField } from "@/components/form";
import { FeedCard, isWide } from "@/components/feed-card";
import { isPickItem, PickCard, type PickItem } from "@/components/pick-card";
import { JustPosted } from "@/components/just-posted";
import { PromoCard } from "@/components/promo-card";
import { PeopleStrip, PeopleSuggestions } from "@/components/people-suggestions";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { loadCachedFeed, saveCachedFeed } from "@/lib/feed-cache";
import { groupFeed, sectionByDay, type FeedGroup } from "@/lib/feed-groups";
import { FEW_FOLLOWS, isPeopleStripItem, sectionsWithPeopleStrip, withPeopleStrip } from "@/lib/people-strip";
import { getFeedPromos, isPromoItem, isPromoSlot, withPromos, type Promo } from "@/lib/ads";
import { appendFeed, getFeed, getForYouFeed, myFollowingCount, searchUsers } from "@/lib/social";
import { getSuggestions, type Suggestion } from "@/lib/suggestions";
import { useTabRepress } from "@/lib/use-scroll-top";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";
import { useHiddenTypes } from "@/lib/content-types";
import { useUnread } from "@/providers/unread-provider";
import { useBlockedIds } from "@/lib/blocked-store";

/** Akışın üstünde: "Bir şey paylaş…" (gönderi yazma ekranını açar). */
function Composer() {
  return (
    <Link href="/post-new" asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
        <View style={styles.composer}>
          <Ionicons name="create-outline" size={20} color={colors.accent} />
          <Text style={styles.composerText}>{t("post.composer")}</Text>
        </View>
      </Pressable>
    </Link>
  );
}

const EXTRAS_MS = 5 * 60_000;
const SLOW_MS = 1500;

/** Sana özel kartının üstündeki küçük gerekçe ("Kütüphanende de var" vb.). */
function reasonOf(g: FeedGroup): string | null {
  return (g.kind === "library" ? g.items[0]?.reason : g.item.reason) ?? null;
}

export default function FeedScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  // Meme yapıcıdan paylaşınca buraya gelinir: az önce paylaşılan en üstte.
  const { posted } = useLocalSearchParams<{ posted?: string }>();
  const [closedPost, setClosedPost] = useState<string | null>(null);
  const postedCard =
    posted && closedPost !== posted ? <JustPosted memeId={posted} onClose={() => setClosedPost(posted)} /> : null;
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  // Sayfalama güncel sayfa gelince açılır (cihazdaki eski sayfaya ekleme yapılmaz).
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { count: unread, latestUnread, refresh: refreshUnread } = useUnread();
  // Satırda okunmamış en son olay anılır: yeni öneri ya da (gelen/gönderilen öneride) yeni mesaj.
  const latest = latestUnread;
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const q = useDebounced(query.trim(), 300);
  const [users, setUsers] = useState<{ q: string; list: UserSummary[] } | null>(null);
  const [filter, setFilter] = useState<"all" | "reviews" | "ratings" | "memes">("all");
  const [tab, setTab] = useState<"forYou" | "following">("forYou");
  const [forYou, setForYou] = useState<FeedItem[] | null>(null);
  const [forYouMore, setForYouMore] = useState(false);
  useOpenTime("feed", (tab === "forYou" ? forYou : feed) !== null);
  // Akışa serpiştirilen sponsorlu / fırsat kartları.
  const [promos, setPromos] = useState<Promo[]>([]);
  // Sana özel kısa kalırsa araya serpiştirilen öneriler (zevkine göre içerikler).
  const [picks, setPicks] = useState<Suggestion[]>([]);
  // Az kişiyi takip ediyorsa (FEW_FOLLOWS'tan az) akışın arasında "Tanıyabileceğin kişiler" şeridi.
  const [fewFollows, setFewFollows] = useState(false);

  const load = useCallback(async () => {
    if (!myId) return;
    myFollowingCount(myId)
      .then((n) => setFewFollows(n < FEW_FOLLOWS))
      .catch(() => {});
    const [items, picks] = await Promise.all([getFeed(), getForYouFeed().catch(() => [] as FeedItem[])]);
    setFeed(items);
    setMore(items.length === 30);
    setForYou(picks);
    setForYouMore(picks.length === 30);
    saveCachedFeed(myId, { forYou: picks, following: items });
    refreshUnread();
  }, [myId, refreshUnread]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load().catch((e) => logError(e, "feed.refresh"));
    setRefreshing(false);
  }, [load]);
  const onRepress = useCallback(() => {
    // Kişi araması açıksa önce akışa dön.
    if (searchOpen) {
      setSearchOpen(false);
      setQuery("");
    } else void refresh();
  }, [searchOpen, refresh]);
  const { list: scroll, toTop } = useTabRepress(onRepress);

  // Açık olan sekme; odak etkisi okur (sekme değişince yeniden yüklenmesin diye bağımlılık değil).
  const tabRef = useRef(tab);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);
  const extrasAt = useRef<{ id: string; at: number } | null>(null);

  // Sekmeye dönünce yenile (yeni takip). Önce cihazdaki son hali görünür; sunucudan önce açık sekme istenir, gerisi
  // onun ardından: hepsi aynı anda istenince birbirlerini yavaşlatıyorlardı. Okunmamış sayısını UnreadProvider tutar.
  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      let cancelled = false;
      loadCachedFeed(myId).then((c) => {
        if (cancelled) return;
        if (c.forYou) setForYou((v) => v ?? c.forYou!);
        if (c.following) setFeed((v) => v ?? c.following!);
      });
      const following = () =>
        getFeed()
          .then((items) => {
            if (cancelled) return;
            setFeed(items);
            setMore(items.length === 30);
            saveCachedFeed(myId, { following: items });
          })
          // Ağ yoksa eldeki akış kalsın.
          .catch(() => !cancelled && setFeed((v) => v ?? []));
      const picked = () =>
        getForYouFeed()
          .then((items) => {
            if (cancelled) return;
            setForYou(items);
            setForYouMore(items.length === 30);
            saveCachedFeed(myId, { forYou: items });
          })
          .catch(() => !cancelled && setForYou((v) => v ?? []));
      const rest = () => {
        myFollowingCount(myId)
          .then((n) => !cancelled && setFewFollows(n < FEW_FOLLOWS))
          .catch(() => {});
        // Sponsorlu / fırsat kartları ve öneriler sık değişmez: her dönüşte değil, 5 dakikada bir.
        const last = extrasAt.current;
        if (last?.id === myId && Date.now() - last.at < EXTRAS_MS) return;
        extrasAt.current = { id: myId, at: Date.now() };
        const failed = (e: unknown) => {
          extrasAt.current = null;
          logError(e, "feed.load");
        };
        getFeedPromos()
          .then((p) => !cancelled && setPromos(p))
          .catch(failed);
        getSuggestions()
          .then((p) => !cancelled && setPicks(p))
          .catch(failed);
      };
      const [first, second] = tabRef.current === "forYou" ? [picked, following] : [following, picked];
      let timer: ReturnType<typeof setTimeout> | undefined;
      // İlk istek takılırsa gerisi en fazla SLOW_MS bekler.
      const slow = new Promise<void>((done) => {
        timer = setTimeout(done, SLOW_MS);
      });
      Promise.race([first(), slow]).then(() => {
        clearTimeout(timer);
        if (cancelled) return;
        second();
        rest();
      });
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [myId]),
  );

  useEffect(() => {
    if (!myId || q.length < 2) return;
    let cancelled = false;
    searchUsers(q, myId).then((list) => !cancelled && setUsers({ q, list }));
    return () => {
      cancelled = true;
    };
  }, [q, myId]);

  const loadingMore = useRef(false);
  async function loadMore() {
    const mine = tab === "forYou";
    const list = mine ? forYou : feed;
    if (loadingMore.current || !list?.length || !(mine ? forYouMore : more)) return;
    loadingMore.current = true;
    try {
      const next = mine ? await getForYouFeed(list.length) : await getFeed(list[list.length - 1].at);
      const joined = appendFeed(list, next);
      // Bu arada akış yenilendiyse eski sayfaya ekleme yapılmaz.
      (mine ? setForYou : setFeed)((now) => (now === list ? joined : now));
      // Yeni bir şey gelmediyse dur: aynı sayfa tekrar tekrar istenmesin.
      (mine ? setForYouMore : setMore)(next.length >= 30 && joined.length > list.length);
    } catch (e) {
      // Bağlantı koptu: eldekiler kalır, sona yeniden gelince denenir.
      logError(e, "feed.loadMore");
    } finally {
      loadingMore.current = false;
    }
  }

  const blockedIds = useBlockedIds();
  const byFilter = (f: FeedItem) =>
    // Engellenen kişinin paylaşımları akışın yenilenmesini beklemeden kalkar.
    !blockedIds.has(f.user.id) &&
    (filter === "reviews"
      ? f.kind === "review"
      : filter === "ratings"
        ? f.rating !== null
        : filter === "memes"
          ? f.kind === "meme"
          : true);
  const sections = sectionByDay(groupFeed((feed ?? []).filter(byFilter)));
  // Sana özel sıralı gelir: güne bölmeden, sırası korunarak.
  const forYouGroups = groupFeed((forYou ?? []).filter(byFilter));
  // İlk kart 3. gönderiden sonra, sonra her 6 gönderide bir (filtre seçiliyken kart yok); akış kısaysa sonda bir kart.
  const promoOn = filter === "all";
  // Topluluk küçükken (ya da yeni kullanıcıda) Sana özel boş kalmasın: iki gönderide bir zevkine göre bir öneri,
  // akış çok kısaysa sonda birkaç öneri daha. (Üstteki öneri şeridi kalktı: aynı liste Ara'da var.)
  // Kapatılan türler ekranda süzülür (tür yeniden açılınca hemen geri gelsin).
  const hiddenTypes = useHiddenTypes();
  const shownPicks = picks.filter((p) => !hiddenTypes.has(p.type));
  const forYouItems: (FeedGroup | PickItem)[] = (() => {
    if (filter !== "all" || forYou === null || forYouGroups.length >= 15 || shownPicks.length === 0)
      return forYouGroups;
    const pool = shownPicks;
    const out: (FeedGroup | PickItem)[] = [];
    let p = 0;
    const take = () => {
      out.push({ pick: pool[p], key: `pick-${pool[p].id}` });
      p++;
    };
    forYouGroups.forEach((g, i) => {
      out.push(g);
      if ((i + 1) % 2 === 0 && p < pool.length) take();
    });
    while (out.length < 10 && p < pool.length) take();
    return out;
  })();
  // YouTube kuralı (Developer Policies III.G.1.d): YouTube içeriği olan ekranda reklam / sponsorlu içerik olamaz.
  // Listede YouTube kesitinden yapılmış meme varsa o listede sponsorlu kart gösterilmez.
  const hasYouTube = (items: unknown[]) =>
    items.some((g) => {
      const x = g as Partial<FeedGroup> & { item?: { meme?: { imageUrl?: string } | null } };
      return x.kind === "meme" && /(^|\.)ytimg\.com\//.test(x.item?.meme?.imageUrl ?? "");
    });
  const forYouPromoted = withPromos(forYouItems, promoOn && !hasYouTube(forYouItems) ? promos : [], 6).list;
  const showStrip = fewFollows && filter === "all";
  const forYouList = showStrip ? withPeopleStrip(forYouPromoted) : forYouPromoted;
  const followingAds = promoOn && !hasYouTube(sections.flatMap((sec) => sec.data));
  const followingSections = (() => {
    let used = 0;
    let seen = 0;
    const out = sections.map((sec) => {
      const data: (FeedGroup | { promo: Promo; key: string })[] = [];
      for (const g of sec.data) {
        data.push(g);
        seen++;
        if (followingAds && isPromoSlot(seen) && used < promos.length) {
          data.push({ promo: promos[used], key: `promo-${promos[used].id}` });
          used++;
        }
      }
      return { ...sec, data };
    });
    const last = out[out.length - 1];
    if (followingAds && used === 0 && last && promos.length > 0) {
      last.data.push({ promo: promos[0], key: `promo-${promos[0].id}` });
    }
    return showStrip ? sectionsWithPeopleStrip(out) : out;
  })();
  const current = tab === "forYou" ? forYou : feed;

  const chips =
    (current ?? []).length > 0 ? (
      <View style={styles.chips}>
        {(
          [
            ["all", t("feed.all")],
            ["reviews", t("feed.reviews")],
            ["ratings", t("feed.ratings")],
            ["memes", t("feed.memes")],
          ] as const
        ).map(([key, label]) => (
          <Pressable key={key} onPress={() => setFilter(key)} style={[styles.chip, filter === key && styles.chipOn]}>
            <Text
              style={[styles.chipText, filter === key && styles.chipTextOn]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : undefined;

  const searching = q.length >= 2;
  const userResults = searching && users?.q === q ? users.list : null;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.heading}>{t("feed.title")}</Text>
        <View style={styles.flex} />
        <Pressable
          style={styles.icon}
          hitSlop={8}
          accessibilityLabel={t("feed.findFriends")}
          onPress={() => {
            setSearchOpen((v) => !v);
            setQuery("");
          }}
        >
          <Ionicons name={searchOpen ? "close" : "search"} size={22} color={colors.text} />
          <Text style={styles.iconLabel}>{searchOpen ? t("common.close") : t("feed.searchPeople")}</Text>
        </Pressable>
        {klipyAvailable ? (
          <Link href="/gifs" asChild>
            <Pressable style={styles.icon} hitSlop={8} accessibilityLabel={t("klipy.title")}>
              <Ionicons name="happy-outline" size={22} color={colors.text} />
              <Text style={styles.iconLabel}>GIF</Text>
            </Pressable>
          </Link>
        ) : null}
        {/* Reels ve Sizden ana sayfada; burada yalnızca akışa ait işler (kişi ara, GIF, mesajlar). */}
        <Link href="/inbox" asChild>
          <Pressable style={styles.icon} hitSlop={8} accessibilityLabel={t("profile.inbox")}>
            <Ionicons name="paper-plane-outline" size={22} color={colors.text} />
            <Text style={styles.iconLabel}>{t("feed.messages")}</Text>
            {unread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
              </View>
            ) : null}
          </Pressable>
        </Link>
      </View>

      {searchOpen ? (
        <View style={styles.searchBox}>
          <TextField
            placeholder={t("feed.searchPlaceholder")}
            value={query}
            onChangeText={setQuery}
            clearButtonMode="while-editing"
            autoFocus
          />
        </View>
      ) : null}

      {/* Yeni öneri / mesaj varken ince bir şerit: kimden geldiği yazar. */}
      {!searching && unread > 0 && latest ? (
        <Link href="/inbox" asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <View style={styles.inboxStrip}>
              <Ionicons name="paper-plane" size={15} color={colors.text} />
              <Text style={styles.inboxStripText} numberOfLines={1}>
                {t(
                  !threadTitle(latest)
                    ? "feed.stripMessage"
                    : latest.direction === "received" && !latest.recReadAt
                    ? "feed.stripRecommended"
                    : latest.direction === "sent"
                      ? "feed.stripReplied"
                      : "feed.stripWrote",
                  { name: latest.other.displayName ?? latest.other.username, title: threadTitle(latest) },
                )}
              </Text>
              <Text style={styles.inboxStripCount}>{t("incomingRecs.new", { count: unread })}</Text>
            </View>
          </Pressable>
        </Link>
      ) : null}

      {!searching ? (
        <View style={styles.tabs}>
          {(
            [
              ["forYou", t("feed.forYou")],
              ["following", t("feed.following")],
            ] as const
          ).map(([key, label]) => (
            <Pressable key={key} onPress={() => (tab === key ? toTop() : setTab(key))} style={styles.tab}>
              <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
              <View style={[styles.tabBar, tab === key && styles.tabBarOn]} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {searching ? (
        <FlatList
          {...listPerfClip}
          {...scroll}
          data={userResults ?? []}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            userResults === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>{t("feed.noUser")}</Text>
            )
          }
          renderItem={({ item }) => <UserRow user={item} />}
        />
      ) : tab === "forYou" ? (
        <FlatList
          {...listPerfClip}
          {...scroll}
          testID="feed-for-you"
          data={forYouList}
          keyExtractor={(g) => g.key}
          contentContainerStyle={styles.list}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={refresh} />}
          ListHeaderComponent={
            <>
              {postedCard}
              <Composer />
              {chips}
            </>
          }
          renderItem={({ item }) =>
            isPeopleStripItem(item) ? (
              <PeopleStrip />
            ) : isPromoItem(item) ? (
              <PromoCard promo={item.promo} />
            ) : isPickItem(item) ? (
              <PickCard pick={item.pick} />
            ) : (
              <View>
                {reasonOf(item) ? (
                  <Text style={[styles.reason, isWide(item) && styles.reasonWide]}>{reasonOf(item)}</Text>
                ) : null}
                <FeedCard group={item} />
              </View>
            )
          }
          ListEmptyComponent={
            forYou === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.empty}>{filter === "all" ? t("feed.emptyForYou") : t("feed.emptyFilter")}</Text>
                {filter === "all" ? (
                  <Pressable onPress={() => router.push("/taste")} style={styles.emptyButton}>
                    <Ionicons name="sparkles" size={16} color={colors.text} />
                    <Text style={styles.emptyButtonText}>{t("feed.pickTaste")}</Text>
                  </Pressable>
                ) : null}
              </View>
            )
          }
        />
      ) : (
        <SectionList
          {...listPerfClip}
          {...scroll}
          sections={followingSections}
          keyExtractor={(g) => g.key}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={refresh} />}
          ListHeaderComponent={
            <>
              {postedCard}
              <Composer />
              {chips}
            </>
          }
          renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
          renderItem={({ item }) =>
            isPeopleStripItem(item) ? (
              <PeopleStrip />
            ) : isPromoItem(item) ? (
              <PromoCard promo={item.promo} />
            ) : (
              <FeedCard group={item} />
            )
          }
          ListEmptyComponent={
            feed === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.empty}>{filter === "all" ? t("feed.emptyFollowing") : t("feed.emptyFilter")}</Text>
                {/* Yeni kullanıcı: kimi takip edeceğini bilmez; benzer zevkte / etkin kişiler tek dokunuşla. */}
                {filter === "all" ? (
                  <Pressable onPress={() => router.push("/find-friends")} style={styles.emptyButton}>
                    <Text style={styles.emptyButtonText}>{t("findFriends.open")}</Text>
                  </Pressable>
                ) : null}
                {filter === "all" ? <PeopleSuggestions onFollowed={() => void load()} /> : null}
              </View>
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  emptyBox: { alignItems: "center", gap: 14 },
  emptyButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.accentFill,
  },
  emptyButtonText: { color: colors.text, fontSize: 14, fontWeight: "800" },
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  heading: {
    color: colors.text,
    fontSize: 28,
    fontFamily: fonts.display,
    marginTop: 8,
  },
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
  searchBox: { paddingHorizontal: 16, marginTop: 8 },
  tabs: {
    flexDirection: "row",
    marginTop: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tab: { flex: 1, alignItems: "center", paddingTop: 10 },
  tabText: { color: colors.textMuted, fontSize: 15, fontWeight: "700", paddingBottom: 10 },
  tabTextOn: { color: colors.text, fontWeight: "800" },
  tabBar: { height: 3, width: 56, borderRadius: 2, backgroundColor: "transparent" },
  tabBarOn: { backgroundColor: colors.accentFill },
  // Simgelerin altında kısa adları: ne işe yaradıkları ilk bakışta anlaşılsın.
  icon: { alignItems: "center", gap: 2, paddingHorizontal: 2, marginLeft: 10, minWidth: 40 },
  iconLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "600" },
  inboxStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.accentFill,
  },
  inboxStripText: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "600" },
  inboxStripCount: { color: colors.text, fontSize: 12, fontWeight: "800" },
  reason: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 12,
    marginBottom: -6,
  },
  // Geniş kapaklı kartta kapağın üstüne binmesin.
  reasonWide: { marginBottom: 8 },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 30,
  },
  day: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginTop: 14,
    marginBottom: 8,
  },
  // Arama kutusundan ayrık ve ortalı dursun.
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  composerText: { color: colors.textMuted, fontSize: 15, flex: 1 },
  // Dört süzgeç tek satırda, sayfa genişliğini paylaşır; kaydırma ve alt satır yok.
  chips: { flexDirection: "row", gap: 4, marginTop: 14, marginBottom: 6 },
  chip: {
    flexGrow: 1,
    flexShrink: 1,
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 4,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
  separator: { height: 1, backgroundColor: colors.border },
  card: { paddingVertical: 14, gap: 10 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardText: { flex: 1, color: colors.textSoft, fontSize: 14 },
  bold: { color: colors.text, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  media: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
  },
  poster: {
    width: 54,
    height: 80,
    borderRadius: 6,
    backgroundColor: colors.border,
  },
  flex: { flex: 1, gap: 4 },
  mediaTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  rating: { color: colors.star, fontSize: 13, fontWeight: "700" },
  body: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  spoiler: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
});
