import Ionicons from "@expo/vector-icons/Ionicons";
import {
  hasReadProgress,
  isReadSeries,
  type Availability,
  type AvailabilityKind,
  type MediaDetail,
  isSquareCover,
} from "@momenta/shared";
import { Image } from "expo-image";
import { Link, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { NotSuggestedButton } from "@/components/not-suggested-button";
import { PosterImage } from "@/components/poster-image";
import { MusicTracks } from "@/components/music-tracks";
import { PodcastEpisodes } from "@/components/podcast-episodes";
import { LibraryControls } from "@/components/library-controls";
import { AddToListButton } from "@/components/add-to-list-button";
import { BookProgress } from "@/components/book-progress";
import { EpisodeProgress } from "@/components/episode-progress";
import { Pressable } from "@/components/pressable";
import { RecommendButton } from "@/components/recommend-button";
import { BookStores } from "@/components/book-stores";
import { MemesSection } from "@/components/memes-section";
import { ReviewsSection } from "@/components/reviews-section";
import { StorePrices } from "@/components/store-prices";
import { FallbackCover } from "@/components/fallback-cover";
import { YoutubeSection } from "@/components/youtube-section";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { HEADER_SPACE } from "@/constants/layout";
import { supabase } from "@/lib/supabase";
import { mediaTypeLabels, typeLabelOf } from "@/lib/labels";
import { dateLocale, formatNumber, t } from "@/lib/i18n";
import { genreLabel } from "@/lib/genres";
import { useOpenTime } from "@/lib/open-time";
import { isAiring } from "@/lib/progress";
import { useReducedMotion } from "@/lib/reduced-motion";
import { useHideTitleMemes } from "@/lib/title-memes-pref";

const kindLabels = (): Record<AvailabilityKind, string> => ({
  stream: t("mediaDetail.kind.stream"),
  free: t("mediaDetail.kind.free"),
  rent: t("mediaDetail.kind.rent"),
  buy: t("mediaDetail.kind.buy"),
  store: t("mediaDetail.kind.store"),
});
const KIND_ORDER: AvailabilityKind[] = ["stream", "free", "rent", "buy", "store"];

function formatPrice(amount: number, currency: string | null): string {
  if (amount === 0) return t("mediaDetail.free");
  const symbol = currency === "USD" ? "$" : currency === "TRY" ? "₺" : currency === "EUR" ? "€" : "";
  return symbol ? `${symbol}${amount.toFixed(2)}` : `${amount.toFixed(2)} ${currency ?? ""}`.trim();
}

const SOURCE_NAMES: Record<string, string> = {
  openlibrary: "Open Library",
  anilist: "AniList",
  gcd: "Grand Comics Database",
};

function attributionText(sources: string[]): string {
  const parts: string[] = [];
  if (sources.includes("tmdb")) parts.push(t("mediaDetail.attribution.tmdb"));
  if (sources.includes("justwatch")) parts.push(t("mediaDetail.attribution.justwatch"));
  if (sources.includes("anilist")) parts.push(t("mediaDetail.attribution.anilist"));
  if (sources.includes("igdb")) parts.push(t("mediaDetail.attribution.igdb"));
  if (sources.includes("steam")) parts.push(t("mediaDetail.attribution.steam"));
  if (sources.includes("openlibrary")) parts.push(t("mediaDetail.attribution.openlibrary"));
  if (sources.includes("openalex")) parts.push(t("mediaDetail.attribution.openalex"));
  if (sources.includes("itunes")) parts.push(t("mediaDetail.attribution.itunes"));
  if (sources.includes("applemusic")) parts.push(t("mediaDetail.attribution.applemusic"));
  if (sources.includes("applebooks")) parts.push(t("mediaDetail.attribution.applebooks"));
  if (sources.includes("applecomics")) parts.push(t("mediaDetail.attribution.applecomics"));
  if (sources.includes("gcd")) parts.push(t("mediaDetail.attribution.gcd"));
  let text = t("mediaDetail.attribution.sentence", { parts: parts.join(", ") });
  text = text.charAt(0).toLocaleUpperCase(dateLocale()) + text.slice(1);
  if (sources.includes("tmdb")) {
    text += ` ${t("mediaDetail.attribution.tmdbNotice")}`;
  }
  return text;
}

function formatRuntime(detail: MediaDetail): string | null {
  if (detail.type === "youtube" && detail.youtube) {
    const y = detail.youtube;
    const parts =
      y.kind === "channel"
        ? [
            y.subscribers
              ? t("youtube.subscribers", { count: formatNumber(y.subscribers, { notation: "compact" }) })
              : null,
            y.videoCount ? t("youtube.videos", { count: formatNumber(y.videoCount) }) : null,
          ]
        : [y.itemCount ? t("youtube.videos", { count: formatNumber(y.itemCount) }) : null];
    const out = parts.filter(Boolean).join(" · ");
    return out || null;
  }
  if (detail.type === "comic") return detail.issues ? t("mediaDetail.issues", { count: detail.issues }) : null;
  if (isReadSeries(detail.type)) {
    // Devam eden serilerde AniList sayı vermiyor: yalnızca bilinenler.
    const parts = [
      detail.chapters ? t("mediaDetail.chapters", { count: detail.chapters }) : null,
      detail.volumes ? t("mediaDetail.volumes", { count: detail.volumes }) : null,
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  }
  if (detail.type === "article") {
    return detail.citations ? t("mediaDetail.citations", { count: formatNumber(detail.citations) }) : null;
  }
  if (detail.type === "book") return detail.pages ? t("mediaDetail.pages", { count: detail.pages }) : null;
  if (detail.type === "podcast")
    return detail.episodeCount ? t("mediaDetail.episodes", { count: detail.episodeCount }) : null;
  if (detail.type === "music") {
    const kind = detail.musicKind === "track" ? t("mediaDetail.song") : t("mediaDetail.album");
    return detail.runtimeMinutes ? `${kind} · ${t("mediaDetail.minutes", { count: detail.runtimeMinutes })}` : kind;
  }
  if (detail.seasons) {
    return `${t("mediaDetail.seasons", { count: detail.seasons })}${detail.episodes ? ` · ${t("mediaDetail.episodes", { count: detail.episodes })}` : ""}`;
  }
  if (!detail.runtimeMinutes) return null;
  const h = Math.floor(detail.runtimeMinutes / 60);
  const m = detail.runtimeMinutes % 60;
  return h ? t("mediaDetail.hoursMinutes", { h, m }) : t("mediaDetail.minutes", { count: m });
}

/** Sunucunun arkadaki tazelemesine tanınan süre. */
const REFRESH_MS = 5000;

export default function MediaDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useState<{ id: string; detail: MediaDetail | null; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    supabase.functions.invoke<MediaDetail>("media-detail", { body: { id } }).then(({ data, error }) => {
      if (cancelled) return;
      setState({ id, detail: data ?? null, error: error || !data ? t("mediaDetail.loadFailed") : null });
      if (!data?.refreshing) return;
      // Eldeki bilgi gösterildi, sunucu arkada tazeliyor: yenisi gelince yerine geçer (gelmezse eskisi kalır).
      timer = setTimeout(() => {
        supabase.functions
          .invoke<MediaDetail>("media-detail", { body: { id, fresh: true } })
          .then(({ data: next }) => !cancelled && next && setState({ id, detail: next, error: null }));
      }, REFRESH_MS);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id]);

  const current = state?.id === id ? state : null;
  useOpenTime("media", !!current?.detail);
  // Kütüphane butonları ile yorumlar aynı puanı gösterir; biri değişince diğeri yeniden okur.
  const [syncKey, setSyncKey] = useState(0);
  const hideMemes = useHideTitleMemes();
  // Yorumlar sayfanın sonunda: üstteki kısayol oraya indirir.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const commentsY = useRef(0);
  const reduced = useReducedMotion();
  const bumpSync = () => setSyncKey((k) => k + 1);

  if (!current) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (current.error || !current.detail) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{current.error}</Text>
      </View>
    );
  }

  const d = current.detail;
  // Manga / novel: biçim (manhwa, one-shot, light novel…) ve yayın durumu.
  const typeLabel = isReadSeries(d.type)
    ? typeLabelOf(d)
    : d.youtube
      ? typeLabelOf({ type: d.type, ytKind: d.youtube.kind })
      : mediaTypeLabels()[d.type];
  const facts = [
    typeLabel,
    d.year,
    d.publishStatus ? t(`mediaDetail.publishStatus.${d.publishStatus}`) : null,
    formatRuntime(d),
  ]
    .filter(Boolean)
    .join(" · ");
  // Müzik ve podcastte kapak kare, arka plan kapağın bulanık hâli.
  const music = isSquareCover(d.type);
  const tracked = d.type === "tv" || d.type === "anime" || hasReadProgress(d.type) || d.youtube?.kind === "playlist";

  return (
    <ScrollView
      ref={scroller}
      style={styles.container}
      contentContainerStyle={styles.content}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View style={styles.hero}>
        {d.backdropUrl ? (
          <Image source={d.backdropUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : music && d.posterUrl ? (
          // Müzikte arka plan görseli yok: kapağın bulanık hâli.
          <Image source={d.posterUrl} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={30} />
        ) : null}
        <View style={styles.heroShade} />
      </View>

      <View style={styles.header}>
        {d.posterUrl ? (
          <PosterImage
            source={d.posterUrl}
            title={d.title}
            type={d.type}
            style={[styles.poster, music && styles.posterSquare]}
            contentFit="cover"
          />
        ) : (
          <FallbackCover
            title={d.title}
            type={d.type}
            subtitle={d.authors?.[0] ?? d.venue ?? null}
            width={110}
            height={music ? 110 : 165}
          />
        )}
        <View style={styles.headerInfo}>
          <Text style={styles.title}>{d.title}</Text>
          {d.originalTitle && d.originalTitle !== d.title ? <Text style={styles.muted}>{d.originalTitle}</Text> : null}
          <Text style={styles.facts}>{facts}</Text>
          {d.developer ? <Text style={styles.muted}>{d.developer}</Text> : null}
          {d.publisher ? <Text style={styles.muted}>{d.publisher}</Text> : null}
          {d.venue && d.venue !== d.originalTitle ? (
            <Text style={styles.muted} numberOfLines={2}>
              {d.venue}
            </Text>
          ) : null}
          {(d.people ?? []).map((person) => (
            <Link key={person.personId} href={{ pathname: "/person/[id]", params: { id: person.personId } }} asChild>
              <Pressable hitSlop={4}>
                <Text style={styles.muted}>
                  {person.role}: <Text style={styles.personLink}>{person.name}</Text>
                </Text>
              </Pressable>
            </Link>
          ))}
          {(d.staff ?? []).map((s) => (
            <Text key={`${s.role}:${s.name}`} style={styles.muted}>
              {s.role}: <Text style={styles.staffName}>{s.name}</Text>
            </Text>
          ))}
          {d.voteAverage ? <Text style={styles.score}>★ {d.voteAverage.toFixed(1)}</Text> : null}
          {d.momentaRating ? (
            <Text style={styles.momentaScore}>
              {t("mediaDetail.momentaRating", {
                rating: d.momentaRating.rating.toFixed(1),
                votes: formatNumber(d.momentaRating.votes),
              })}
            </Text>
          ) : null}
          {d.steamReviews ? (
            <Text style={styles.muted}>
              {t("mediaDetail.steamReviews", {
                pct: d.steamReviews.positivePct,
                count: formatNumber(d.steamReviews.total),
              })}
            </Text>
          ) : null}
          <Pressable
            onPress={() => scroller.current?.scrollTo({ y: commentsY.current - HEADER_SPACE + 20, animated: !reduced })}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.toComments}
          >
            <Ionicons name="chatbox-ellipses-outline" size={15} color={colors.accent} />
            <Text style={styles.groupLinkText}>{t("reviewsSection.title")}</Text>
            <Ionicons name="arrow-down" size={14} color={colors.accent} />
          </Pressable>
        </View>
      </View>

      {/* Şarkı tek tek işaretlenecek bir şey değil: müzikte önce listeye ekleme gelir. */}
      {d.type === "music" ? (
        <View style={styles.playlistAdd}>
          <AddToListButton mediaId={d.id} title={d.title} filled />
        </View>
      ) : null}
      <LibraryControls
        mediaId={d.id}
        type={d.type}
        sub={d.youtube?.kind}
        airing={isAiring(d.seasonEpisodes, d.lastAired)}
        syncKey={syncKey}
        onChange={bumpSync}
        watchOptions={[
          ...new Set(
            d.availability
              .filter((a) => !a.global && (a.kind === "stream" || a.kind === "free"))
              .map((a) => a.provider),
          ),
        ]}
        progress={
          d.type === "book" ? (
            <BookProgress key={d.id} mediaId={d.id} pages={d.pages} syncKey={syncKey} onChange={bumpSync} />
          ) : tracked ? (
            <EpisodeProgress
              mediaId={d.id}
              type={d.type}
              seasonEpisodes={d.seasonEpisodes}
              lastAired={d.lastAired}
              nextAiring={d.nextAiring}
              readTotal={
                d.type === "novel"
                  ? d.volumes
                  : d.type === "comic"
                    ? d.issues
                    : d.type === "youtube"
                      ? d.youtube?.itemCount
                      : d.chapters
              }
              ongoing={d.publishStatus === "releasing" || d.publishStatus === "hiatus"}
              videoSeries={d.youtube?.kind === "playlist"}
              syncKey={syncKey}
              onChange={bumpSync}
            />
          ) : null
        }
      />
      <View style={styles.recommend}>
        <RecommendButton mediaId={d.id} title={d.title} />
        {d.type === "music" ? null : <AddToListButton mediaId={d.id} title={d.title} />}
        <Link href={{ pathname: "/group-new", params: { mediaId: d.id, title: d.title } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View style={styles.groupLink}>
              <Ionicons name="chatbubbles-outline" size={16} color={colors.accent} />
              <Text style={styles.groupLinkText}>{t("mediaDetail.groupChat")}</Text>
            </View>
          </Pressable>
        </Link>
        <NotSuggestedButton id={d.id} title={d.title} />
      </View>

      {d.genres.length > 0 ? (
        <View style={styles.chips}>
          {d.genres.map((g) => (
            <View key={g} style={styles.chip}>
              <Text style={styles.chipText}>{genreLabel(g)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {d.platforms && d.platforms.length > 0 ? (
        <Text style={styles.platforms}>{t("mediaDetail.platforms", { list: d.platforms.join(" · ") })}</Text>
      ) : null}

      {d.tagline ? <Text style={styles.tagline}>“{d.tagline}”</Text> : null}
      {d.overview ? <Text style={styles.overview}>{d.overview}</Text> : null}

      {d.type === "music" ? <MusicTracks detail={d} /> : null}
      {d.type === "podcast" ? <PodcastEpisodes detail={d} /> : null}
      {d.type === "youtube" ? <YoutubeSection detail={d} /> : null}

      <WhereToWatch
        availability={d.availability}
        type={d.type}
        title={d.title}
        year={d.year}
        hasPrices={(d.storePrices?.length ?? 0) > 0}
      />
      {d.type === "game" ? <StorePrices prices={d.storePrices ?? []} low={d.priceLow} /> : null}
      {d.type === "book" ? <BookStores title={d.title} author={d.authors?.[0]} /> : null}
      {/* Manga / novel ciltleri Türkiye'deki kitapçılarda da satılıyor (yazarın romaji adı aramayı bozar: yalnızca ad). */}
      {isReadSeries(d.type) ? <BookStores title={d.title} /> : null}

      {d.cast.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>
            {d.castKind === "characters" ? t("mediaDetail.characters") : t("mediaDetail.actors")}
          </Text>
          <ScrollView
            horizontal
            scrollsToTop={false}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.castRow}
          >
            {d.cast.map((c) => {
              const card = (
                <View style={styles.castItem}>
                  {c.photoUrl ? (
                    <Image source={c.photoUrl} style={styles.castPhoto} contentFit="cover" />
                  ) : (
                    <View style={[styles.castPhoto, styles.posterEmpty]} />
                  )}
                  <Text style={styles.castName} numberOfLines={2}>
                    {c.name}
                  </Text>
                  {c.character ? (
                    <Text style={styles.castChar} numberOfLines={1}>
                      {c.character}
                    </Text>
                  ) : null}
                </View>
              );
              return c.personId ? (
                <Link
                  key={`${c.name}-${c.character}`}
                  href={{ pathname: "/person/[id]", params: { id: c.personId } }}
                  asChild
                >
                  <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>{card}</Pressable>
                </Link>
              ) : (
                <View key={`${c.name}-${c.character}`}>{card}</View>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      {d.creationId ? (
        <Link href={{ pathname: "/creation/[id]", params: { id: d.creationId } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View style={styles.creationLink}>
              <Ionicons name="color-palette-outline" size={18} color={colors.accent} />
              <Text style={styles.creationLinkText}>{t("mediaDetail.openCreation")}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
          </Pressable>
        </Link>
      ) : null}

      {hideMemes ? null : (
        <>
          <MemesSection mediaId={d.id} title={d.title} kind="still" />
          <MemesSection mediaId={d.id} title={d.title} kind="clip" />
        </>
      )}

      <View
        testID="comments"
        onLayout={(e) => {
          commentsY.current = e.nativeEvent.layout.y;
        }}
      >
        <ReviewsSection mediaId={d.id} type={d.type} syncKey={syncKey} onChange={bumpSync} title={d.title} />
      </View>

      {d.sources.length > 0 ? <Text style={styles.attribution}>{attributionText(d.sources)}</Text> : null}
      {d.sourceLinks && Object.keys(d.sourceLinks).length > 0 ? (
        <Text style={[styles.attribution, styles.sourceLinks]}>
          {Object.entries(d.sourceLinks).map(([k, url], i) => (
            <Text key={k}>
              {i > 0 ? " · " : ""}
              <Text style={styles.sourceLink} onPress={() => WebBrowser.openBrowserAsync(url)}>
                {SOURCE_NAMES[k] ?? k} ↗
              </Text>
            </Text>
          ))}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function WhereToWatch({
  availability: all,
  type,
  title,
  year,
  hasPrices,
}: {
  availability: Availability[];
  type: MediaDetail["type"];
  title: string;
  year: number | null;
  hasPrices: boolean;
}) {
  const purchasable = type === "game" || type === "book";
  const heading =
    type === "article"
      ? t("mediaDetail.whereRead")
      : purchasable
        ? t("mediaDetail.whereBuy")
        : t("mediaDetail.whereWatch");
  const availability = all.filter((a) => !a.global);
  const global = all.filter((a) => a.global);

  // Kitapta mağazalar ve fiyat karşılaştırma ayrı bölümde (BookStores); YouTube'da "YouTube'da aç" (YoutubeSection).
  if (type === "book" || type === "youtube") return null;

  // Manga / novel: AniList'teki resmî okuma platformları; çizgi roman: Apple Books, Kindle, GCD (bölgeden bağımsız).
  if (hasReadProgress(type)) {
    return (
      <>
        <Text style={styles.sectionTitle}>{t("mediaDetail.whereRead")}</Text>
        <View style={styles.kindBlock}>
          {global.length === 0 ? (
            <Text style={styles.muted}>{t("mediaDetail.noReadLink")}</Text>
          ) : (
            <>
              <Text style={styles.kindLabel}>
                {type === "comic" ? t("mediaDetail.links") : t("mediaDetail.readLinks")}
              </Text>
              <View style={styles.providers}>
                {global.map((a) => (
                  <ProviderChip key={a.provider} availability={a} />
                ))}
              </View>
              <Text style={styles.note}>{t("mediaDetail.intlNote")}</Text>
            </>
          )}
        </View>
      </>
    );
  }

  if (type === "music" || type === "podcast" || type === "audiobook") {
    if (global.length === 0) return null;
    return (
      <>
        <Text style={styles.sectionTitle}>{t("mediaDetail.whereListen")}</Text>
        <View style={styles.kindBlock}>
          <View style={styles.providers}>
            {global.map((a) => (
              <ProviderChip key={a.provider} availability={a} />
            ))}
          </View>
        </View>
      </>
    );
  }

  if (availability.length === 0 && global.length === 0) {
    // Oyunda mağaza fiyatları zaten aşağıda; makalede boş başlık gösterme.
    if (hasPrices || type === "article") return null;
    const upcoming = year == null || year > new Date().getFullYear();
    const watchable = type === "movie" || type === "tv" || type === "anime";
    return (
      <>
        <Text style={styles.sectionTitle}>{heading}</Text>
        <View style={styles.kindBlock}>
          <Text style={styles.muted}>
            {upcoming
              ? t("mediaDetail.notReleased")
              : watchable
                ? t("mediaDetail.notOnPlatforms")
                : t("mediaDetail.noLink")}
          </Text>
          {!upcoming && watchable ? (
            <Pressable
              onPress={() =>
                WebBrowser.openBrowserAsync(`https://www.justwatch.com/tr/arama?q=${encodeURIComponent(title)}`)
              }
              style={styles.searchLink}
              hitSlop={6}
            >
              <Ionicons name="search" size={14} color={colors.accent} />
              <Text style={styles.searchLinkText}>{t("mediaDetail.searchJustWatch")}</Text>
            </Pressable>
          ) : null}
        </View>
      </>
    );
  }

  return (
    <>
      <Text style={styles.sectionTitle}>{heading}</Text>
      {availability.length === 0 ? (
        <Text style={[styles.muted, styles.kindBlock]}>{t("mediaDetail.noPlatformInfo")}</Text>
      ) : null}
      {KIND_ORDER.map((kind) => {
        const items = availability.filter((a) => a.kind === kind);
        if (items.length === 0) return null;
        return (
          <View key={kind} style={styles.kindBlock}>
            <Text style={styles.kindLabel}>
              {type === "article" && kind === "free"
                ? t("mediaDetail.readFree")
                : type === "article" && kind === "store"
                  ? t("mediaDetail.publisherPage")
                  : kindLabels()[kind]}
            </Text>
            <View style={styles.providers}>
              {items.map((a) => (
                <ProviderChip key={a.provider} availability={a} />
              ))}
            </View>
          </View>
        );
      })}
      {global.length > 0 ? (
        <View style={styles.kindBlock}>
          <Text style={styles.kindLabel}>{t("mediaDetail.intlLinks")}</Text>
          <View style={styles.providers}>
            {global.map((a) => (
              <ProviderChip key={a.provider} availability={a} />
            ))}
          </View>
          <Text style={styles.note}>{t("mediaDetail.intlNote")}</Text>
        </View>
      ) : null}
    </>
  );
}

function ProviderChip({ availability: a }: { availability: Availability }) {
  return (
    <Pressable
      disabled={!a.url}
      onPress={() => a.url && WebBrowser.openBrowserAsync(a.url)}
      style={({ pressed }) => [styles.provider, !a.logoUrl && styles.providerNoLogo, pressed && { opacity: 0.6 }]}
    >
      {a.logoUrl ? <Image source={a.logoUrl} style={styles.providerLogo} contentFit="cover" /> : null}
      <Text style={styles.providerName} numberOfLines={1}>
        {a.provider}
      </Text>
      {a.price !== null && a.price !== undefined ? (
        <Text style={styles.price}>{formatPrice(a.price, a.currency)}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  playlistAdd: { paddingHorizontal: 20, marginTop: 20 },
  creationLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 20,
    marginTop: 20,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  creationLinkText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 48 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24 },
  hero: { height: 240, backgroundColor: colors.surface },
  heroShade: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.shade },
  header: { flexDirection: "row", gap: 16, paddingHorizontal: 20, marginTop: -60 },
  poster: { width: 110, height: 165, borderRadius: 10, backgroundColor: colors.surface },
  posterSquare: { height: 110 },
  posterEmpty: { borderWidth: 1, borderColor: colors.border },
  headerInfo: { flex: 1, justifyContent: "flex-end", gap: 4 },
  title: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  facts: { color: colors.textSoft, fontSize: 14 },
  score: { color: colors.star, fontSize: 15, fontWeight: "700" },
  momentaScore: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 20, marginTop: 16 },
  chip: { backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: colors.textSoft, fontSize: 13, fontWeight: "600" },
  recommend: { paddingHorizontal: 20, marginTop: 10, flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 4 },
  toComments: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 4 },
  groupLink: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  groupLinkText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  staffName: { color: colors.textSoft, fontWeight: "600" },
  personLink: { color: colors.accent, fontWeight: "700" },
  platforms: { color: colors.textMuted, fontSize: 13, paddingHorizontal: 20, marginTop: 12 },
  tagline: { color: colors.textMuted, fontStyle: "italic", fontSize: 15, paddingHorizontal: 20, marginTop: 16 },
  overview: { color: colors.textSoft, fontSize: 15, lineHeight: 23, paddingHorizontal: 20, marginTop: 12 },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontFamily: fonts.display,
    paddingHorizontal: 20,
    marginTop: 28,
    marginBottom: 10,
  },
  searchLink: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  searchLinkText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  kindBlock: { paddingHorizontal: 20, marginBottom: 14 },
  kindLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "600", marginBottom: 8 },
  providers: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  provider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingRight: 12,
    overflow: "hidden",
  },
  providerLogo: { width: 36, height: 36 },
  price: { color: colors.ok, fontSize: 14, fontWeight: "700" },
  providerNoLogo: { paddingLeft: 12, paddingVertical: 9 },
  note: { color: colors.textMuted, fontSize: 12, marginTop: 8 },
  providerName: { color: colors.text, fontSize: 14, fontWeight: "600", maxWidth: 140 },
  castRow: { paddingHorizontal: 20, gap: 12 },
  castItem: { width: 84 },
  castPhoto: { width: 84, height: 110, borderRadius: 8, backgroundColor: colors.surface },
  castName: { color: colors.text, fontSize: 12, fontWeight: "600", marginTop: 6 },
  castChar: { color: colors.textMuted, fontSize: 12 },
  sourceLinks: { marginTop: 6 },
  sourceLink: { color: colors.textSoft, textDecorationLine: "underline" },
  attribution: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
    paddingHorizontal: 20,
    marginTop: 32,
  },
});
