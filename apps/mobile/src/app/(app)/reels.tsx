import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { setAudioModeAsync } from "expo-audio";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type FlatListProps,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { RecommendButton } from "@/components/recommend-button";
import { YouTubePlayer } from "@/components/youtube-player";
import { colors } from "@/constants/colors";
import { getMyGroups, sendGroupMessage, type GroupSummary } from "@/lib/groups";
import { removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { lockPortrait, unlockOrientation } from "@/lib/orientation";
import {
  getReels,
  reelKey,
  reportBlockedVideo,
  togetherQuestion,
  videoKindLabel,
  type Reel,
} from "@/lib/reels";
import { useAuth } from "@/providers/auth-provider";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { libraryStatusLabel, mediaTypeLabels } from "@/lib/labels";
import {
  captionFor,
  defaultTrailerPrefs,
  trailerGroup,
  loadTrailerPrefs,
  pickTrailer,
  saveTrailerPrefs,
  trailerLangLabel,
  type TrailerPrefs,
} from "@/lib/trailer-lang";

const SOURCE_ICON: Record<Reel["source"], keyof typeof Ionicons.glyphMap> = {
  for_you: "sparkles",
  upcoming: "rocket",
  popular: "flame",
  creation: "color-palette",
  book: "book",
};

type OnViewable = NonNullable<FlatListProps<Reel>["onViewableItemsChanged"]>;

/** YouTube kapak resmi (video yüklenirken gösterilir). */
const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
/** Büyük (16:9) kapak: tam ekranda duraklatınca. */
const ytMaxThumb = (id: string) => `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;

const mediaTypeOf = (r: Reel): MediaType =>
  r.type === "creation" ? "movie" : r.type;

/**
 * Reels: dikey kaydırılan fragmanlar ve tanıtımlar. Yalnızca ekrandaki video oynar (sessiz başlar).
 * Her birinde: listeye ekle, arkadaşa / gruba "bunu izleyelim mi?" diye gönder, ayrıntı.
 */
export default function ReelsScreen() {
  const { height: windowHeight, width } = useWindowDimensions();
  // Sayfa yüksekliği = listenin gerçekten kapladığı alan (ekran yüksekliğinden farklı olabilir; farklıysa her
  // sayfa biraz kayıp alttaki yazılar ekrandan taşıyordu).
  const [listHeight, setListHeight] = useState(0);
  const height = listHeight || windowHeight;
  // Telefon yan çevrildi: etkin video tam ekran (Reels açıkken ekran yönü kilidi kalkar).
  const landscape = width > windowHeight;
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [rawReels, setReels] = useState<Reel[] | null>(null);
  // Fragman dili tercihi (film / dizi ve anime ayrı): fragmanın o dildeki sürümü oynar.
  const [prefs, setPrefs] = useState<TrailerPrefs>(defaultTrailerPrefs);
  useEffect(() => {
    loadTrailerPrefs().then(setPrefs);
  }, []);
  const prefKey = (r: Reel): keyof TrailerPrefs =>
    r.type === "anime" ? "anime" : "default";
  const chosenTrailer = (r: Reel) =>
    r.trailers?.length ? pickTrailer(r.trailers, prefs[prefKey(r)]) : null;
  // Ekranda oynayacak video: fragmanın seçili dildeki sürümü.
  const reels =
    rawReels?.map((r) => {
      const c = chosenTrailer(r);
      return c ? { ...r, youtubeId: c.key } : r;
    }) ?? null;
  /** Oynayacak video dikey mi (seçili fragman sürümü ya da reel'in videosu). */
  const isVertical = (r: Reel) => {
    const c = chosenTrailer(r);
    return !!(c ? c.vertical : r.vertical);
  };
  /** Fragman dilini sıradaki seçeneğe geçir (Türkçe → İngilizce → orijinal). */
  function cycleTrailerLang(r: Reel) {
    const groups = [...new Set((r.trailers ?? []).map(trailerGroup))];
    if (groups.length < 2) return;
    const chosen = chosenTrailer(r);
    const cur = chosen ? trailerGroup(chosen) : groups[0];
    const next = groups[(groups.indexOf(cur) + 1) % groups.length];
    const updated = { ...prefs, [prefKey(r)]: next };
    setPrefs(updated);
    saveTrailerPrefs(updated);
    tap();
  }
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);
  // Sesli başlar; kullanıcı kapatabilir (iPhone izin vermezse oynatıcı sessize geçer).
  const [muted, setMuted] = useState(false);
  // Ekrandaki video: kullanıcı dokunup durdurdu mu, şu an gerçekten oynuyor mu (otomatik oynatma engellenirse
  // oynat simgesi görünür, dokununca başlar).
  // Duraklatma videoya bağlı: başka videoya geçince kendiliğinden kalkar (ayrıca sıfırlamaya gerek yok).
  const [pausedId, setPausedId] = useState<string | null>(null);
  // Gerçekten oynuyor mu: oynatıcının bildirdiği durum (yeni video yüklenince oynatıcı "başlamadı" bildirir).
  // Hangi video gerçekten oynuyor (oynatıcı bildirir). Videoya bağlı: başka videoya geçince kendiliğinden "oynamıyor".
  const [playingId, setPlayingId] = useState<string | null>(null);
  // Otomatik oynatma engellenen video: yalnızca o zaman "oynat" simgesi (yüklenirken simge gösterilmez).
  const [blockedId, setBlockedId] = useState<string | null>(null);
  // Spoiler içerebilecek sahneler dokunulana kadar oynamaz; açılanlar (video anahtarı).
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const spoilerHidden = (r: Reel) => !!r.spoiler && !!r.youtubeId && !revealed.has(r.youtubeId);
  const [playSignal, setPlaySignal] = useState(0);
  // Video kırpılmadan tam genişlikte (fragmanlar yatay); başlık ile alt bilgiler arasındaki boşluğun ortasında.
  const freeTop = insets.top + 52;
  const freeH = Math.max(0, height - freeTop - 230);
  const videoH = (width * 9) / 16;
  const videoTop = freeTop + Math.max(0, (freeH - videoH) / 2);
  // Dikey video (Shorts): kutu da dikey, boş alanın yüksekliğini kullanır (yatay kutuda küçücük kalıyordu).
  // Dikey kutu sağdaki düğme sütununa (≈96 pt) binmesin: soldaki 16 pt ile sütun arasındaki alana sığar, o alanın
  // ortasında durur.
  const verticalAreaW = Math.max(0, width - 16 - 96);
  const verticalH = Math.min(freeH, (width * 16) / 9, (verticalAreaW * 16) / 9);
  const verticalW = (verticalH * 9) / 16;
  const frame = (vertical: boolean) =>
    vertical
      ? {
          top: freeTop + Math.max(0, (freeH - verticalH) / 2),
          height: verticalH,
          left: 16 + (verticalAreaW - verticalW) / 2,
          width: verticalW,
        }
      : { top: videoTop, height: videoH };
  const [focused, setFocused] = useState(true);
  // Kaydırılırken oynatıcı gizlenir (sayfa kayarken yerinde asılı kalmasın), yerine kapak görünür.
  const [dragging, setDragging] = useState(false);
  const current = reels?.[active] ?? null;
  const paused = !!current?.youtubeId && pausedId === current.youtubeId;
  const playing = !!current?.youtubeId && playingId === current.youtubeId;

  function togglePlay() {
    if (playing) setPausedId(paused ? null : (current?.youtubeId ?? null));
    else {
      setPausedId(null);
      setPlaySignal((n) => n + 1);
    }
  }
  function go(delta: number) {
    const n = reels?.length ?? 0;
    const next = Math.min(Math.max(active + delta, 0), Math.max(n - 1, 0));
    if (next === active) return;
    setActive(next);
  }
  // Yatayda kaydırma hareketleri: dokunmanın başladığı nokta (yalnızca olay işleyicilerinde okunur).
  const touchStart = useRef({ x: 0, y: 0 });
  function onTouchEndLandscape(x: number, y: number) {
    const dx = x - touchStart.current.x;
    const dy = y - touchStart.current.y;
    if (Math.abs(dy) > 40 && Math.abs(dy) >= Math.abs(dx)) go(dy < 0 ? 1 : -1);
    else if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) togglePlay();
  }
  const [sharing, setSharing] = useState<Reel | null>(null);
  // Tam ekran: video yan çevrilmiş olarak tüm ekranı kaplar (telefonu yatırarak izlenir).
  const [fullscreen, setFullscreen] = useState<Reel | null>(null);
  const [fsPaused, setFsPaused] = useState(false);
  const [fsPlaying, setFsPlaying] = useState(false);
  const [fsPlaySignal, setFsPlaySignal] = useState(0);
  // Telefon yan çevrilince elle açılan tam ekran penceresi kapanır (yatay görünüm kendisi tam ekran).
  if (landscape && fullscreen) setFullscreen(null);
  const listRef = useRef<FlatList<Reel>>(null);
  // Tam ekranda dokunmanın başladığı yer (döndürülmüş katmanın kendi koordinatlarında).
  const fsTouch = useRef({ x: 0, y: 0 });
  /** Tam ekrandan çıkmadan sonraki / önceki videoya geç (videosuz ve spoiler'ı gizli olanlar atlanır). */
  function fsGo(delta: 1 | -1) {
    if (!reels || !fullscreen) return;
    const cur = reels.findIndex((r) => r.mediaId === fullscreen.mediaId && r.youtubeId === fullscreen.youtubeId);
    let i = cur + delta;
    while (i >= 0 && i < reels.length && (!reels[i].youtubeId || spoilerHidden(reels[i]))) i += delta;
    if (cur < 0 || i < 0 || i >= reels.length) return;
    setFsPaused(false);
    setFsPlaying(false);
    setFullscreen(reels[i]);
    setActive(i);
  }
  // Tam ekrandaki videonun büyük kapağını önceden indir: duraklatınca beklemeden, tek seferde görünsün.
  const fsVideo = fullscreen?.youtubeId ?? null;
  // Büyük kapağı olmayan video: küçük kapağa düş.
  const [noMaxThumb, setNoMaxThumb] = useState<string | null>(null);
  useEffect(() => {
    if (fsVideo) Image.prefetch(ytMaxThumb(fsVideo));
  }, [fsVideo]);
  /** Tam ekrandan çık: liste o an izlenen videoda dursun. */
  function closeFullscreen() {
    setFullscreen(null);
    listRef.current?.scrollToIndex({ index: active, animated: false });
  }
  function openFullscreen(r: Reel) {
    setFsPaused(false);
    setFsPlaying(false);
    setFullscreen(r);
  }

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      if (Platform.OS !== "web") unlockOrientation();
      // iPhone sessize alınmışken de sesi açılabilsin (videolar uygulama içi web oynatıcıyla çalıyor).
      if (Platform.OS !== "web")
        setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
      return () => {
        setFocused(false);
        // Reels'ten çıkınca uygulama yine dik.
        if (Platform.OS !== "web") {
          lockPortrait();
        }
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (rawReels !== null) return;
      let cancelled = false;
      getReels()
        .then((r) => !cancelled && setReels(r))
        .catch(() => {
          if (cancelled) return;
          setError(true);
          setReels([]);
        });
      return () => {
        cancelled = true;
      };
    }, [rawReels]),
  );

  // Sonraki iki videonun kapak resmini önceden indir (kaydırınca hemen görünsün).
  const upcomingThumbs = (reels ?? [])
    .slice(active + 1, active + 3)
    .map((r) => (r.youtubeId ? ytThumb(r.youtubeId) : null))
    .filter((u): u is string => !!u)
    .join("|");
  useEffect(() => {
    if (upcomingThumbs) Image.prefetch(upcomingThumbs.split("|"));
  }, [upcomingThumbs]);

  // FlatList bu işleyicinin değişmemesini ister: bir kez oluşturulur (setActive kararlı).
  const [onViewable] = useState(() => {
    const handler: OnViewable = ({ viewableItems }) => {
      const first = viewableItems.find((v) => v.isViewable);
      if (first?.index != null) {
        // Yalnızca etkin sayfa. Dikeye dönünce liste yeniden kurulup aynı sayfayı bildirir; oynatma durumuna
        // dokunma (video sürüyor, "oynat" simgesi takılı kalmasın).
        setActive(first.index);
      }
    };
    return handler;
  });

  async function toggleList(r: Reel) {
    tap();
    if (!session) return;
    const adding = !r.myStatus;
    const update = (status: Reel["myStatus"]) =>
      setReels((prev) =>
        (prev ?? []).map((x) =>
          x.mediaId === r.mediaId ? { ...x, myStatus: status } : x,
        ),
      );
    update(adding ? "planned" : null);
    try {
      if (adding)
        await saveLibraryEntry(session.user.id, r.mediaId, {
          status: "planned",
          rating: null,
        });
      else await removeLibraryEntry(session.user.id, r.mediaId);
    } catch {
      update(r.myStatus);
    }
  }

  // Oynatıcı yuvaları: videolu reels'lerin sırası çift / tek olarak iki oynatıcıya dağılır. Ekrandaki (ya da
  // sıradaki) video bir yuvada, ondan sonraki video diğer yuvada beklemede.
  const videoIdx = (reels ?? []).flatMap((r, i) => (r.youtubeId ? [i] : []));
  const k = videoIdx.findIndex((i) => i >= active);
  const slotVideo: [number | undefined, number | undefined] = [
    undefined,
    undefined,
  ];
  if (k >= 0) {
    slotVideo[k % 2] = videoIdx[k];
    slotVideo[(k + 1) % 2] = videoIdx[k + 1] ?? videoIdx[k - 1];
  }
  const activeSlot = current?.youtubeId && k >= 0 ? k % 2 : -1;

  /** Video oynatılamıyor: listeden çıkar (fragmanın bir dil sürümüyse yalnızca o sürüm). YouTube'un kendi hatasıysa
   * (ülkede yasak, gömmeye kapalı) sunucuya da bildir; yalnızca yavaş yüklendiyse bildirme. */
  function videoFailed(mediaId: string, vid: string, code: string) {
    setReels((prev) =>
      (prev ?? []).flatMap((x) => {
        if (x.trailers?.some((tr) => tr.key === vid)) {
          const rest = x.trailers.filter((tr) => tr.key !== vid);
          return rest.length
            ? [{ ...x, youtubeId: rest[0].key, trailers: rest }]
            : [];
        }
        return x.youtubeId === vid ? [] : [x];
      }),
    );
    if (code === "embed") reportBlockedVideo(mediaId, vid);
  }

  function openDetail(r: Reel) {
    if (r.creationId)
      router.push({ pathname: "/creation/[id]", params: { id: r.creationId } });
    else router.push({ pathname: "/media/[id]", params: { id: r.mediaId } });
  }

  return (
    <View style={styles.container}>
      {reels === null ? (
        <ActivityIndicator color={colors.accent} style={styles.center} />
      ) : reels.length === 0 ? (
        <Text style={[styles.empty, styles.center]}>
          {error ? t("reels.loadFailed") : t("reels.noTrailers")}
        </Text>
      ) : landscape ? (
        // Yatay: etkin video tüm ekranı kaplar (oynatıcı aşağıda, aynı örnek); kitaplarda kapak.
        <View style={styles.landscape}>
          {current && !current.youtubeId && current.posterUrl ? (
            <Image
              source={current.posterUrl}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
            />
          ) : null}
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={reels}
          initialScrollIndex={active < reels.length ? active : 0}
          keyExtractor={reelKey}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          decelerationRate="fast"
          onLayout={(e) =>
            setListHeight(Math.round(e.nativeEvent.layout.height))
          }
          snapToInterval={height}
          getItemLayout={(_, index) => ({
            length: height,
            offset: height * index,
            index,
          })}
          onViewableItemsChanged={onViewable}
          onScrollBeginDrag={() => setDragging(true)}
          onMomentumScrollEnd={() => setDragging(false)}
          viewabilityConfig={{ itemVisiblePercentThreshold: 70 }}
          windowSize={3}
          renderItem={({ item, index }) => (
            <View style={{ width, height }}>
              {/* Arka planda poster (video yüklenene kadar ve kitaplarda) */}
              {item.posterUrl ? (
                <Image
                  source={item.posterUrl}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  blurRadius={item.youtubeId ? 30 : 0}
                />
              ) : null}
              <View style={styles.dim} />
              {item.youtubeId ? (
                <View style={[styles.video, frame(isVertical(item))]}>
                  {item.posterUrl ? (
                    <Image
                      source={item.posterUrl}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : null}
                  <Ionicons
                    name="play-circle"
                    size={56}
                    color="rgba(255,255,255,0.85)"
                    style={styles.playIcon}
                  />
                  {index === active && Platform.OS !== "web" ? (
                    // Dokun: oynat / duraklat. Oynatıcı bu alanın üstünde durur ama dokunmaları buraya geçirir.
                    <Pressable
                      style={StyleSheet.absoluteFill}
                      onPress={togglePlay}
                      accessibilityLabel={
                        playing && !paused ? t("reels.pause") : t("reels.play")
                      }
                    />
                  ) : null}
                  {spoilerHidden(item) ? (
                    <View style={[StyleSheet.absoluteFill, styles.spoilerCover]}>
                      <Image
                        source={ytThumb(item.youtubeId)}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        blurRadius={40}
                      />
                      <View style={[StyleSheet.absoluteFill, styles.pauseDim]} />
                      <Ionicons name="eye-off" size={26} color="#fff" />
                      <Text style={styles.spoilerText}>{t("reels.spoilerWarning")}</Text>
                      <Pressable
                        style={styles.spoilerButton}
                        onPress={() =>
                          setRevealed((prev) => new Set(prev).add(item.youtubeId!))
                        }
                      >
                        <Text style={styles.spoilerButtonText}>{t("reels.spoilerShow")}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Alt bilgi */}
              <View style={[styles.info, { bottom: insets.bottom + 24 }]}>
                <View style={styles.reason}>
                  <Ionicons
                    name={SOURCE_ICON[item.source]}
                    size={12}
                    color={colors.text}
                  />
                  <Text style={styles.reasonText} numberOfLines={1}>
                    {item.reason}
                  </Text>
                </View>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.meta}>
                  {item.type === "creation"
                    ? t("reels.fromYou")
                    : mediaTypeLabels()[item.type]}
                  {item.year ? ` · ${item.year}` : ""}
                  {item.videoKind ? ` · ${videoKindLabel(item.videoKind)}` : ""}
                </Text>
                {item.overview ? (
                  <Text
                    style={styles.overview}
                    numberOfLines={item.youtubeId ? 2 : 6}
                  >
                    {item.overview}
                  </Text>
                ) : null}
              </View>

            </View>
          )}
        />
      )}

      {/* İki oynatıcı: biri ekrandaki videoyu oynatır (dikeyde videonun yerinde, yatayda tam ekran), diğeri
          sıradaki videoyu görünmeden önceden yükler. Kaydırınca yer değiştirirler; WebView'ler yeniden kurulmaz. */}
      {focused && !fullscreen && reels
        ? ([0, 1] as const).map((slot) => {
            const idx = slotVideo[slot];
            if (idx === undefined) return null;
            const item = reels[idx];
            const vid = item.youtubeId!;
            // Spoiler gizliyse oynatıcı beklemede kalır (gösterilene kadar oynamaz).
            const isActive = slot === activeSlot && !spoilerHidden(item);
            const chosen = chosenTrailer(item);
            return (
              <View
                key={`player-${slot}`}
                pointerEvents="none"
                style={
                  !isActive
                    ? [styles.video, frame(isVertical(item)), styles.hidden]
                    : landscape
                      ? styles.landscapePlayer
                      : [
                          styles.video,
                          frame(isVertical(item)),
                          { opacity: dragging ? 0 : 1 },
                        ]
                }
              >
                {/* Video başlayana kadar YouTube kapak resmi: ekran siyah kalmasın. */}
                {isActive ? (
                  <Image
                    source={ytThumb(vid)}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : null}
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    Platform.OS !== "web" &&
                      isActive &&
                      !playing &&
                      !paused &&
                      styles.hidden,
                  ]}
                >
                  <YouTubePlayer
                    videoId={vid}
                    standby={!isActive}
                    // YouTube'un üst şeridi (başlık, kanal) ve logosu kutunun dışında kalsın.
                    cropChrome
                    vertical={isVertical(item)}
                    captionLang={chosen ? captionFor(chosen.lang) : null}
                    muted={muted}
                    paused={isActive && paused}
                    playSignal={playSignal}
                    onPlayingChange={(p) =>
                      setPlayingId((cur) =>
                        p ? vid : cur === vid ? null : cur,
                      )
                    }
                    onAutoMuted={() => setMuted(true)}
                    onAutoplayBlocked={() => setBlockedId(vid)}
                    onError={(code) => videoFailed(item.mediaId, vid, code)}
                  />
                </View>
                {/* Duraklatınca YouTube'un "Diğer videolar" paneli görünmesin: kapak resmi ve karartma. */}
                {isActive && Platform.OS !== "web" && paused ? (
                  <>
                    <Image
                      source={ytThumb(vid)}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                    <View style={[StyleSheet.absoluteFill, styles.pauseDim]} />
                  </>
                ) : null}
                {isActive &&
                Platform.OS !== "web" &&
                (paused || (!playing && blockedId === vid)) ? (
                  <View style={[StyleSheet.absoluteFill, styles.playOverlay]}>
                    <Ionicons
                      name="play-circle"
                      size={landscape ? 72 : 64}
                      color="rgba(255,255,255,0.9)"
                    />
                  </View>
                ) : null}
              </View>
            );
          })
        : null}

      {!landscape && current && !fullscreen ? (
        <>
        {/* Sağdaki düğmeler: oynatıcının üstünde ayrı katman (video düğmeleri örtmesin); ekrandaki videoya ait. */}
        <View style={[styles.actions, { bottom: insets.bottom + 28 }]}>
          <Action
            icon={
              current.myStatus ? "checkmark-circle" : "add-circle-outline"
            }
            label={
              current.myStatus
                ? t("reels.inList")
                : libraryStatusLabel(mediaTypeOf(current), "planned")
            }
            onPress={() => toggleList(current)}
            on={!!current.myStatus}
          />
          <Action
            icon="paper-plane-outline"
            label={t("reels.send")}
            onPress={() => setSharing(current)}
          />
          <Action
            icon="information-circle-outline"
            label={t("reels.detail")}
            onPress={() => openDetail(current)}
          />
          {current.youtubeId && current.type !== "creation" ? (
            <Action
              icon="cut-outline"
              label={t("reels.makeClip")}
              onPress={() =>
                router.push({
                  pathname: "/meme-new",
                  params: {
                    mediaId: current.mediaId,
                    title: current.title,
                    mode: "dub",
                    video: current.youtubeId!,
                  },
                })
              }
            />
          ) : null}
          {current.youtubeId && Platform.OS !== "web" ? (
            <Action
              icon="expand-outline"
              label={t("reels.fullscreen")}
              onPress={() => openFullscreen(current)}
            />
          ) : null}
          {(current.trailers?.length ?? 0) > 1 ? (
            <Action
              icon="language-outline"
              label={trailerLangLabel(chosenTrailer(current))}
              onPress={() => cycleTrailerLang(current)}
            />
          ) : null}
          {current.youtubeId ? (
            <Action
              icon={muted ? "volume-mute-outline" : "volume-high-outline"}
              label={muted ? t("reels.muted") : t("reels.sound")}
              onPress={() => setMuted((m) => !m)}
            />
          ) : null}
        </View>
        </>
      ) : null}

      {landscape && current ? (
        // Yatay denetimler: dokun = oynat / duraklat, yukarı / sola kaydır = sonraki, aşağı / sağa = önceki.
        <View
          style={StyleSheet.absoluteFill}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => {
            touchStart.current = {
              x: e.nativeEvent.pageX,
              y: e.nativeEvent.pageY,
            };
          }}
          onResponderRelease={(e) =>
            onTouchEndLandscape(e.nativeEvent.pageX, e.nativeEvent.pageY)
          }
        >
          <Text
            style={[styles.landscapeTitle, { left: insets.left + 56 }]}
            numberOfLines={1}
          >
            {current.title}
          </Text>
          <Text style={[styles.landscapeCount, { right: insets.right + 20 }]}>
            {active + 1} / {reels?.length ?? 0}
          </Text>
          {current.youtubeId ? (
            <Pressable
              onPress={() => setMuted((m) => !m)}
              style={[
                styles.fullButton,
                styles.landscapeMute,
                { right: insets.right + 20 },
              ]}
              hitSlop={12}
              accessibilityLabel={
                muted ? t("reels.soundOn") : t("reels.soundOff")
              }
            >
              <Ionicons
                name={muted ? "volume-mute" : "volume-high"}
                size={24}
                color={colors.text}
              />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={() => router.back()}
        style={[styles.back, { top: insets.top + 8 }]}
        hitSlop={10}
      >
        <Ionicons name="chevron-back" size={26} color={colors.text} />
      </Pressable>
      {landscape ? null : (
        <Text style={[styles.heading, { top: insets.top + 12 }]}>Reels</Text>
      )}

      {sharing ? (
        <ShareSheet reel={sharing} onClose={() => setSharing(null)} />
      ) : null}

      <Modal
        visible={fullscreen !== null}
        animationType="fade"
        supportedOrientations={["portrait"]}
        onRequestClose={closeFullscreen}
      >
        <View style={styles.full}>
          {fullscreen?.youtubeId ? (
            // Yan çevrilmiş alan: içindeki düğmeler de döner, telefon yatayken doğru köşelerde durur.
            <View
              style={[
                styles.fullRotated,
                {
                  width: windowHeight,
                  height: width,
                  left: (width - windowHeight) / 2,
                  top: (windowHeight - width) / 2,
                },
              ]}
            >
              <YouTubePlayer
                videoId={fullscreen.youtubeId}
                muted={muted}
                paused={fsPaused}
                playSignal={fsPlaySignal}
                onPlayingChange={setFsPlaying}
                onAutoMuted={() => setMuted(true)}
              />
              {/* Duraklatınca YouTube'un "Diğer videolar" paneli görünmesin: kapak resmi ve karartma. */}
              {fsPaused ? (
                <>
                  {/* Video ekrana sığdırılarak oynar: kapak da 16:9 yüksek çözünürlüklü sürümüyle, kırpılmadan
                      (4:3 küçük kapak geniş ekranda kırpılıp altı kesiliyordu). Büyük sürüm yoksa küçüğü. */}
                  <Image
                    source={
                      noMaxThumb === fullscreen.youtubeId
                        ? ytThumb(fullscreen.youtubeId)
                        : ytMaxThumb(fullscreen.youtubeId)
                    }
                    onError={() => setNoMaxThumb(fullscreen.youtubeId)}
                    style={[StyleSheet.absoluteFill, styles.fullCover]}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                    // Tek seferde, yumuşak geçişle (önceden indirildiği için beklemeden; küçük → büyük zıplaması yok).
                    transition={180}
                  />
                  <View style={[StyleSheet.absoluteFill, styles.pauseDim]} />
                </>
              ) : null}
              {/* Dokun: oynat / duraklat. Yukarı ya da sola kaydır: sonraki video, aşağı ya da sağa: önceki. */}
              <View
                style={StyleSheet.absoluteFill}
                accessibilityRole="button"
                accessibilityLabel={fsPlaying && !fsPaused ? t("reels.pause") : t("reels.play")}
                onStartShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  fsTouch.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
                }}
                onResponderRelease={(e) => {
                  const dx = e.nativeEvent.locationX - fsTouch.current.x;
                  const dy = e.nativeEvent.locationY - fsTouch.current.y;
                  if (Math.abs(dy) > 40 && Math.abs(dy) >= Math.abs(dx)) fsGo(dy < 0 ? 1 : -1);
                  else if (Math.abs(dx) > 40) fsGo(dx < 0 ? 1 : -1);
                  else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
                    if (fsPlaying) setFsPaused((p) => !p);
                    else {
                      setFsPaused(false);
                      setFsPlaySignal((n) => n + 1);
                    }
                  }
                }}
              >
                {!fsPlaying || fsPaused ? (
                  <View style={styles.playOverlay}>
                    <Ionicons name="play-circle" size={72} color="rgba(255,255,255,0.9)" />
                  </View>
                ) : null}
              </View>
              <Pressable
                onPress={closeFullscreen}
                style={[styles.fullButton, styles.fullClose]}
                hitSlop={12}
                accessibilityLabel={t("reels.exitFullscreen")}
              >
                <Ionicons
                  name="contract-outline"
                  size={26}
                  color={colors.text}
                />
              </Pressable>
              <Pressable
                onPress={() => setMuted((m) => !m)}
                style={[styles.fullButton, styles.fullMute]}
                hitSlop={12}
                accessibilityLabel={
                  muted ? t("reels.soundOn") : t("reels.soundOff")
                }
              >
                <Ionicons
                  name={muted ? "volume-mute" : "volume-high"}
                  size={24}
                  color={colors.text}
                />
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  on = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  on?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
      hitSlop={6}
    >
      <Ionicons
        name={icon}
        size={32}
        color={on ? colors.accent : colors.text}
      />
      <Text style={styles.actionText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Gönder: arkadaşa öner (mevcut öneri sohbeti) ya da bir gruba "bunu izleyelim mi?" kartı. */
function ShareSheet({ reel, onClose }: { reel: Reel; onClose: () => void }) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const question = togetherQuestion(reel.type);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMyGroups()
        .then((g) => !cancelled && setGroups(g))
        .catch(() => !cancelled && setGroups([]));
      return () => {
        cancelled = true;
      };
    }, []),
  );

  async function sendToGroup(g: GroupSummary) {
    setSending(g.id);
    try {
      await sendGroupMessage(g.id, question, false, undefined, reel.mediaId);
      onClose();
      Alert.alert(t("reels.sentTitle"), t("reels.sentBody", { name: g.name }), [
        { text: t("common.ok") },
        {
          text: t("reels.goGroup"),
          onPress: () =>
            router.push({ pathname: "/group/[id]", params: { id: g.id } }),
        },
      ]);
    } catch {
      Alert.alert(t("reels.sendFailed"), t("reels.tryAgain"));
    } finally {
      setSending(null);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <SafeAreaView edges={["bottom"]}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {reel.title}
            </Text>
            <Text style={styles.sheetSub}>{question}</Text>

            <RecommendButton
              mediaId={reel.mediaId}
              title={reel.title}
              renderTrigger={(open) => (
                <Pressable
                  onPress={open}
                  style={({ pressed }) => [
                    styles.option,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Ionicons
                    name="person-outline"
                    size={22}
                    color={colors.accent}
                  />
                  <Text style={styles.optionText}>
                    {t("reels.recommendFriend")}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={colors.textMuted}
                  />
                </Pressable>
              )}
            />

            <Text style={styles.groupsTitle}>{t("reels.sendGroups")}</Text>
            {groups === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : groups.length === 0 ? (
              <Text style={styles.sheetSub}>{t("reels.noGroups")}</Text>
            ) : (
              groups.slice(0, 8).map((g) => (
                <Pressable
                  key={g.id}
                  onPress={() => sendToGroup(g)}
                  disabled={sending !== null}
                  style={({ pressed }) => [
                    styles.option,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Ionicons
                    name="people-outline"
                    size={22}
                    color={colors.accent}
                  />
                  <Text style={styles.optionText} numberOfLines={1}>
                    {g.name}
                  </Text>
                  {sending === g.id ? (
                    <ActivityIndicator color={colors.accent} />
                  ) : (
                    <Ionicons name="send" size={16} color={colors.textMuted} />
                  )}
                </Pressable>
              ))
            )}
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullCover: { backgroundColor: "#000" },
  spoilerCover: { alignItems: "center", justifyContent: "center", gap: 10, overflow: "hidden" },
  spoilerText: { color: "#fff", fontSize: 15, fontWeight: "700", textAlign: "center", paddingHorizontal: 24 },
  spoilerButton: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.22)" },
  spoilerButtonText: { color: "#fff", fontWeight: "800" },
  hidden: { opacity: 0 },
  container: { flex: 1, backgroundColor: "#000" },
  center: {
    flex: 1,
    textAlignVertical: "center",
    alignSelf: "center",
    marginTop: "60%",
  },
  empty: {
    color: colors.textMuted,
    fontSize: 15,
    textAlign: "center",
    paddingHorizontal: 30,
  },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.55)" },
  video: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: "#000",
    justifyContent: "center",
    overflow: "hidden",
  },
  playIcon: { alignSelf: "center" },
  playOverlay: { flex: 1, alignItems: "center", justifyContent: "center" },
  pauseDim: { backgroundColor: "rgba(0,0,0,0.35)" },
  info: { position: "absolute", left: 16, right: 96, gap: 6 },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: "rgba(124,58,237,0.85)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  reasonText: { color: colors.text, fontSize: 12, fontWeight: "800" },
  title: { color: colors.text, fontSize: 24, fontWeight: "900" },
  meta: { color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: "600" },
  overview: { color: "rgba(255,255,255,0.85)", fontSize: 14, lineHeight: 20 },
  actions: {
    position: "absolute",
    right: 10,
    alignItems: "center",
    gap: 18,
    width: 78,
  },
  full: { flex: 1, backgroundColor: "#000" },
  landscape: { flex: 1, backgroundColor: "#000" },
  landscapePlayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#000",
  },
  landscapeCount: {
    position: "absolute",
    top: 20,
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    opacity: 0.8,
  },
  landscapeTitle: {
    position: "absolute",
    top: 16,
    right: 120,
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    textShadowColor: "#000",
    textShadowRadius: 6,
  },
  landscapeMute: { bottom: 20 },
  fullRotated: { position: "absolute", transform: [{ rotate: "90deg" }] },
  fullButton: {
    position: "absolute",
    padding: 8,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 22,
  },
  fullClose: { top: 16, right: 24 },
  fullMute: { bottom: 16, right: 24 },
  action: { alignItems: "center", gap: 3 },
  actionText: { color: colors.text, fontSize: 11, fontWeight: "700" },
  back: { position: "absolute", left: 12, padding: 4 },
  heading: {
    position: "absolute",
    alignSelf: "center",
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  sheetSub: {
    color: colors.textMuted,
    fontSize: 14,
    marginTop: 4,
    marginBottom: 12,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  optionText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
  groupsTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 10,
    marginBottom: 8,
  },
});
