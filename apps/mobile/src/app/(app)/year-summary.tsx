import type { LibraryItem } from "@momenta/shared";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListCover } from "@/components/list-card";
import { FallbackCover } from "@/components/fallback-cover";
import { Pressable } from "@/components/pressable";
import { SeasonSparks } from "@/components/season-sparks";
import { SendToChatSheet } from "@/components/send-to-chat-sheet";
import { sendGroupMessage } from "@/lib/groups";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { genreLabel } from "@/lib/genres";
import { dateLocale, formatNumber, t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { listFinishedIn } from "@/lib/library";
import { getLikedLists, type LikedList } from "@/lib/lists";
import { useOwnSeason } from "@/lib/own-season";
import { logError } from "@/lib/report-error";
import { sendMessage, startChat } from "@/lib/social";
import { captureView, snapshotAvailable, type ViewHandle } from "@/lib/snapshot";
import { trackEvent } from "@/lib/usage";
import { useAuth } from "@/providers/auth-provider";
import { yearPicks, type YearPicks } from "@/lib/year-picks";
import {
  busiestMonth,
  getYearSummary,
  hoursOf,
  seasonYear,
  summaryText,
  type YearItem,
  type YearSummary,
} from "@/lib/year-summary";

/** Ayın ortası: ay başının gece yarısı, eski yılların saat farkıyla önceki aya düşüyordu (Ocak yerine Aralık). */
const monthName = (i: number) => new Date(2000, i, 15, 12).toLocaleDateString(dateLocale(), { month: "long" });
const PADDING = 20;
const GAP = 10;
/** Geniş ekranda (iPad, web) kapaklar dev olmasın. */
const MAX_WIDTH = 520;

/**
 * Yıl özeti: o yıl bitirdiklerin, tahmini süren, sevdiğin türler, en yüksek puanlıların, en yoğun ayın. Üstteki kart
 * görsel olarak paylaşılır (iPhone, ekran görüntüsü modülü olan derleme); olmayan yerde metin paylaşılır. Uygulama
 * içinde de paylaşılır: akışa gönderi (metin hazır gelir, düzenlenebilir) ya da bir sohbete mesaj.
 */
export default function YearSummaryScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const season = useOwnSeason();
  const params = useLocalSearchParams<{ year?: string }>();
  const year = Number(params.year) || seasonYear() || new Date().getFullYear();
  const [data, setData] = useState<YearSummary | null | undefined>(undefined);
  const [picks, setPicks] = useState<YearPicks | null>(null);
  const [likedLists, setLikedLists] = useState<LikedList[]>([]);
  const { width } = useWindowDimensions();
  const [sharing, setSharing] = useState(false);
  const [sendingToChat, setSendingToChat] = useState(false);
  const cardRef = useRef<ViewHandle>(null);

  useEffect(() => {
    let cancelled = false;
    trackEvent("screen:year_summary");
    getYearSummary(year)
      .then((d) => !cancelled && setData(d))
      .catch((e) => {
        logError(e, "yearSummary.load");
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [year]);

  // Kapaklar ayrı gelir: gelmezse özet sayılarla yine açılır.
  useEffect(() => {
    if (!myId) return;
    let cancelled = false;
    listFinishedIn(myId, year)
      .then((items) => !cancelled && setPicks(yearPicks(items, year)))
      .catch((e) => logError(e, "yearSummary.picks"));
    return () => {
      cancelled = true;
    };
  }, [myId, year]);

  useEffect(() => {
    let cancelled = false;
    getLikedLists(year)
      .then((lists) => !cancelled && setLikedLists(lists))
      .catch((e) => logError(e, "yearSummary.lists"));
    return () => {
      cancelled = true;
    };
  }, [year]);

  async function share() {
    if (!data) return;
    setSharing(true);
    trackEvent("action:year_summary.share");
    try {
      // RN Share yalnızca iOS'ta görsel (url) paylaşır; Android ve web'de metin.
      if (Platform.OS === "ios" && snapshotAvailable && cardRef.current) {
        const uri = await captureView(cardRef.current);
        await Share.share({ url: uri });
      } else {
        await Share.share({ message: summaryText(data, genreLabel) });
      }
    } catch (e) {
      logError(e, "yearSummary.share");
    } finally {
      setSharing(false);
    }
  }

  function postToFeed() {
    if (!data) return;
    trackEvent("action:year_summary.post");
    router.push({ pathname: "/post-new", params: { body: summaryText(data, genreLabel, { inApp: true }) } });
  }

  function openChatSheet() {
    trackEvent("action:year_summary.chat");
    setSendingToChat(true);
  }

  const header = <Stack.Screen options={{ headerTitle: t("yearSummary.title", { year }) }} />;

  if (data === undefined) {
    return (
      <View style={styles.center}>
        {header}
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (data === null || data.total === 0) {
    return (
      <View style={styles.center}>
        {header}
        <Text style={styles.muted}>
          {data === null ? t("yearSummary.loadFailed") : t("yearSummary.empty", { year })}
        </Text>
        {data ? (
          <Link href="/taste" asChild>
            <Pressable style={styles.emptyButton}>
              <Text style={styles.emptyButtonText}>{t("library.startTaste")}</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
    );
  }

  const hours = hoursOf(data.minutes);
  const busy = busiestMonth(data.months);
  const inner = Math.min(width, MAX_WIDTH) - PADDING * 2;
  const third = Math.floor((inner - GAP * 2) / 3);
  const quarter = Math.floor((inner - GAP * 3) / 4);
  const moments = yearMoments(data, picks);
  const types = mediaTypeLabels();

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        {/* Paylaşılan kart: yalnızca bu kartın içindekiler görsele girer. Afiş yok: veri kaynaklarının (TMDB, IGDB…)
            görselleri uygulama dışına paylaşılan bir görsele konmaz; favoriler başlık olarak yazılır. */}
        <View ref={cardRef} collapsable={false} style={[styles.card, season && styles.cardThemed]} testID="year-card">
          {season ? <SeasonSparks season={season} tint big /> : null}
          <Text style={styles.cardBrand}>Momenta</Text>
          <Text style={styles.cardYear}>{data.year}</Text>
          <Text style={styles.cardBig}>{t("yearSummary.finished", { count: data.total })}</Text>
          {hours > 0 ? (
            <Text style={styles.cardSub}>{t("yearSummary.hours", { hours: formatNumber(hours) })}</Text>
          ) : null}
          {data.top_rated.length ? (
            <View style={styles.cardFavs}>
              <Text style={styles.cardFavsTitle}>{t("yearSummary.cardFavs")}</Text>
              {data.top_rated.slice(0, 3).map((i, n) => (
                <Text key={i.id} style={styles.cardFav} numberOfLines={1}>
                  {n + 1}. {i.title}
                </Text>
              ))}
            </View>
          ) : null}
          {data.top_genres[0] ? (
            <Text style={styles.cardSub}>
              {t("yearSummary.favGenre", { genre: genreLabel(data.top_genres[0].genre) })}
            </Text>
          ) : null}
          <Text style={styles.cardFooter}>mymomenta.app</Text>
        </View>

        <Pressable onPress={share} disabled={sharing} style={styles.shareButton} accessibilityRole="button">
          {sharing ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <>
              <Ionicons name="share-outline" size={18} color={colors.text} />
              <Text style={styles.shareText}>{t("yearSummary.share")}</Text>
            </>
          )}
        </Pressable>
        <View style={styles.inAppRow}>
          <Pressable onPress={postToFeed} style={styles.inAppButton} accessibilityRole="button">
            <Ionicons name="newspaper-outline" size={17} color={colors.text} />
            <Text style={styles.inAppText}>{t("yearSummary.postToFeed")}</Text>
          </Pressable>
          <Pressable onPress={openChatSheet} style={styles.inAppButton} accessibilityRole="button">
            <Ionicons name="chatbubbles-outline" size={17} color={colors.text} />
            <Text style={styles.inAppText}>{t("yearSummary.sendToChat")}</Text>
          </Pressable>
        </View>

        {data.top_rated.length ? (
          <>
            <Text style={styles.section}>{t("yearSummary.topRated")}</Text>
            <View style={styles.podium}>
              {data.top_rated.slice(0, 3).map((i) => (
                <View key={i.id} style={styles.rated}>
                  <Link href={{ pathname: "/media/[id]", params: { id: i.id } }} asChild>
                    <Pressable>
                      <Poster item={i} width={third} />
                      <Text style={styles.ratedTitle} numberOfLines={2}>
                        {i.title}
                      </Text>
                      <Text style={styles.ratedScore}>★ {i.rating}</Text>
                    </Pressable>
                  </Link>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {/* Türe göre: kaç tane olduğu ve yılın seçimi. Liste gelmezse yalnızca sayılar. */}
        <Text style={styles.section}>{t("yearSummary.byType")}</Text>
        {data.by_type.map((b) => {
          const pick = picks?.byType.find((p) => p.type === b.type);
          return pick ? (
            <Moment
              key={b.type}
              label={t(pick.rated ? "yearSummary.typeBest" : "yearSummary.typeLatest", { type: types[b.type] })}
              item={toYearItem(pick.item)}
              detail={`${formatNumber(b.count)} ${t(`stats.shared.${b.type}`)}${pick.rated ? ` · ★ ${pick.item.rating}` : ""}`}
            />
          ) : (
            <Text key={b.type} style={styles.typeLine}>
              <Text style={styles.typeCount}>{formatNumber(b.count)}</Text> {t(`stats.shared.${b.type}`)}
            </Text>
          );
        })}

        {/* Aylar */}
        <Text style={styles.section}>{t("yearSummary.months")}</Text>
        {busy !== null ? (
          <Text style={styles.muted}>
            {t("yearSummary.busiest", { month: monthName(busy), count: data.months[busy] })}
          </Text>
        ) : null}
        <View style={styles.months}>
          {data.months.map((n, i) => {
            const item = picks?.months[i];
            return (
              <View key={i} style={[styles.month, { width: quarter }]}>
                {item ? (
                  <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
                    <Pressable accessibilityLabel={`${monthName(i)}: ${item.media.title}`}>
                      <Poster item={toYearItem(item)} width={quarter} />
                    </Pressable>
                  </Link>
                ) : (
                  <View style={[styles.monthEmpty, { width: quarter, height: Math.round(quarter * 1.5) }]}>
                    <Text style={styles.monthEmptyText}>{n > 0 ? formatNumber(n) : "–"}</Text>
                  </View>
                )}
                <Text style={[styles.monthLabel, i === busy && styles.monthBusy]} numberOfLines={1}>
                  {monthName(i)}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Yıldan anlar: ilk, son, en eski yapım, en çok oynanan, beklediği gibi çıkmayan */}
        {moments.length ? (
          <>
            <Text style={styles.section}>{t("yearSummary.moments")}</Text>
            {moments.map((m) => (
              <Moment key={m.label} {...m} />
            ))}
          </>
        ) : null}

        {likedLists.length ? (
          <>
            <Text style={styles.section}>{t("yearSummary.likedLists")}</Text>
            {likedLists.map((l) => (
              <Link key={l.id} href={{ pathname: "/list/[id]", params: { id: l.id } }} asChild>
                <Pressable>
                  <View style={styles.moment}>
                    <ListCover covers={l.covers} size={56} />
                    <View style={styles.flex}>
                      <Text style={styles.momentLabel}>{l.owner}</Text>
                      <Text style={styles.momentTitle} numberOfLines={2}>
                        {l.title}
                      </Text>
                      <Text style={styles.momentDate}>
                        {t("list.itemCount", { count: l.itemCount })} ·{" "}
                        {l.rating ? `★ ${l.rating}` : `♥ ${t("list.liked")}`}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </Link>
            ))}
          </>
        ) : null}

        {data.top_genres.length ? (
          <>
            <Text style={styles.section}>{t("yearSummary.genres")}</Text>
            <View style={styles.chips}>
              {data.top_genres.map((g) => (
                <View key={g.genre} style={styles.chip}>
                  <Text style={styles.chipText}>
                    {genreLabel(g.genre)} <Text style={styles.chipCount}>{g.count}</Text>
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <View style={styles.grid}>
          {data.avg_rating !== null ? (
            <Stat value={String(data.avg_rating)} label={t("yearSummary.avgRating")} />
          ) : null}
          <Stat value={formatNumber(data.reviews)} label={t("yearSummary.reviews")} />
          <Stat value={formatNumber(data.lists)} label={t("yearSummary.lists")} />
        </View>
        <Text style={styles.hint}>{t("yearSummary.hint")}</Text>
      </ScrollView>
      {sendingToChat ? (
        <SendToChatSheet
          title={t("yearSummary.sendTitle")}
          sentBody={(name) => t("yearSummary.sentBody", { name })}
          onSend={async (to) => {
            if (!myId) throw new Error("no session");
            const text = summaryText(data, genreLabel, { inApp: true });
            if (to.kind === "group") {
              await sendGroupMessage(to.id, text, false);
              return to.id;
            }
            const chat = await startChat(to.id);
            await sendMessage(myId, chat, text);
            return chat;
          }}
          onClose={() => setSendingToChat(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function Poster({ item, width }: { item: YearItem; width: number }) {
  const height = Math.round(width * 1.5);
  return item.poster_url ? (
    <Image
      source={item.poster_url}
      style={{ width, height, borderRadius: 10, backgroundColor: colors.bg }}
      contentFit="cover"
      accessibilityIgnoresInvertColors
    />
  ) : (
    <FallbackCover title={item.title} type={item.type} width={width} height={height} />
  );
}

interface MomentProps {
  label: string;
  item: YearItem;
  detail: string;
}

function Moment({ label, item, detail }: MomentProps) {
  return (
    <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
      <Pressable>
        <View style={styles.moment}>
          <Poster item={item} width={56} />
          <View style={styles.flex}>
            <Text style={styles.momentLabel}>{label}</Text>
            <Text style={styles.momentTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.momentDate}>{detail}</Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

const toYearItem = ({ media: m }: LibraryItem): YearItem => ({
  id: m.id,
  type: m.type,
  title: m.title,
  poster_url: m.posterUrl,
});

/** Yılın sayı olmayan anları; verisi olmayan an hiç gösterilmez. */
function yearMoments(data: YearSummary, picks: YearPicks | null): MomentProps[] {
  const day = (at: string) => new Date(at).toLocaleDateString(dateLocale(), { day: "numeric", month: "long" });
  const out: MomentProps[] = [];
  if (picks?.mostPlayed)
    out.push({
      label: t("yearSummary.mostPlayed"),
      item: toYearItem(picks.mostPlayed),
      detail: t("yearSummary.playedHours", { hours: formatNumber(hoursOf(picks.mostPlayed.playtimeMinutes ?? 0)) }),
    });
  if (picks?.oldest)
    out.push({
      label: t("yearSummary.oldest"),
      item: toYearItem(picks.oldest),
      detail: t("yearSummary.madeIn", { year: picks.oldest.media.year ?? "" }),
    });
  if (picks?.letdown)
    out.push({ label: t("yearSummary.letdown"), item: toYearItem(picks.letdown), detail: `★ ${picks.letdown.rating}` });
  // Aynı içerik iki kez görünmesin: ilk / son, başka bir anla aynıysa atlanır.
  const { first, last } = data;
  const shown = (id: string) => out.some((m) => m.item.id === id);
  if (first && last && first.id !== last.id) {
    if (!shown(last.id)) out.push({ label: t("yearSummary.last"), item: last, detail: day(last.at) });
    if (!shown(first.id)) out.unshift({ label: t("yearSummary.first"), item: first, detail: day(first.at) });
  }
  return out;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileNumber}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24, backgroundColor: colors.bg },
  content: {
    width: "100%",
    maxWidth: MAX_WIDTH,
    alignSelf: "center",
    padding: PADDING,
    paddingTop: HEADER_SPACE + 10,
    gap: 12,
    paddingBottom: 40,
  },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  flex: { flex: 1 },
  emptyButton: { backgroundColor: colors.accentFill, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 999 },
  emptyButtonText: { color: colors.text, fontWeight: "800" },
  card: {
    backgroundColor: colors.accentFill,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    gap: 8,
    overflow: "hidden",
  },
  /** Destekçi teması: mevsimin rengi kehribarla karışmasın. */
  cardThemed: { backgroundColor: colors.surface },
  cardBrand: { color: colors.text, fontSize: 16, fontWeight: "800" },
  cardYear: { color: colors.text, fontSize: 64, fontFamily: fonts.display, lineHeight: 70 },
  cardBig: { color: colors.text, fontSize: 22, fontFamily: fonts.display, textAlign: "center" },
  cardSub: { color: colors.text, fontSize: 15, fontWeight: "600", textAlign: "center" },
  cardFavs: {
    alignSelf: "stretch",
    backgroundColor: "rgba(0,0,0,0.18)",
    borderRadius: 14,
    padding: 12,
    gap: 4,
    marginVertical: 8,
  },
  cardFavsTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  cardFav: { color: colors.text, fontSize: 15, fontWeight: "700" },
  cardFooter: { color: colors.text, fontSize: 12, fontWeight: "700", marginTop: 6 },
  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  shareText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  inAppRow: { flexDirection: "row", gap: 10 },
  inAppButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inAppText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  section: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    flexBasis: "28%",
    flexGrow: 1,
    maxWidth: "32%",
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    gap: 2,
  },
  tileNumber: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  tileLabel: { color: colors.textMuted, fontSize: 13 },
  podium: { flexDirection: "row", gap: GAP },
  rated: { flex: 1, maxWidth: "33%" },
  ratedTitle: { color: colors.text, fontSize: 13, fontWeight: "600", marginTop: 6 },
  ratedScore: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: colors.surface, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  chipCount: { color: colors.textMuted, fontWeight: "600" },
  typeLine: { color: colors.textSoft, fontSize: 14 },
  typeCount: { color: colors.text, fontWeight: "800" },
  months: { flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: 14 },
  month: { gap: 5 },
  monthEmpty: { borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  monthEmptyText: { color: colors.textMuted, fontSize: 15, fontWeight: "700" },
  monthLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700", textAlign: "center" },
  monthBusy: { color: colors.accent },
  moment: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 10,
  },
  momentLabel: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  momentTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  momentDate: { color: colors.textMuted, fontSize: 12 },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 8 },
});
