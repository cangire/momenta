import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { type MediaType } from "@momenta/shared";
import { setAudioModeAsync } from "expo-audio";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Modal,
  ScrollView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type FlatListProps,
  type ScrollViewInstance,
  type ViewStyle,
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
  markReelSeen,
  type ReelsCursor,
  uniqueReels,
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

const mediaTypeOf = (r: Reel): MediaType =>
  r.type === "creation" ? "movie" : r.type;

/**
 * Reels: dikey kaydırılan fragmanlar ve tanıtımlar. Yalnızca ekrandaki video oynar (sessiz başlar).
 * Her birinde: listeye ekle, arkadaşa / gruba "bunu izleyelim mi?" diye gönder, ayrıntı.
 */
export default function ReelsScreen() {
  const { height: windowHeight, width } = useWindowDimensions();
  // Telefon yan çevrildi (yalnızca yatay akışta mümkün): etkin video tam ekran.
  const landscape = width > windowHeight;
  // Liste dikey ölçülerle bir kez kurulur ve yan çevirince de aynı ölçülerde kalır (yalnızca gizlenir). Eskiden yatayda
  // liste kaldırılıp dikeye dönünce yeniden kuruluyordu; sayfalar kayıyor, video yanlış yerde kalıyordu.
  const [pDims, setPDims] = useState<{ w: number; h: number } | null>(null);
  const pW = landscape ? (pDims?.w ?? windowHeight) : width;
  const pH = landscape ? (pDims?.h ?? width) : (pDims?.h ?? windowHeight);
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [rawReels, setReels] = useState<Reel[] | null>(null);
  // Sıradaki sayfa (null: akış bitti).
  const [nextCursor, setNextCursor] = useState<ReelsCursor | null>(null);
  // Fragman dili tercihi (film / dizi ve anime ayrı): fragmanın o dildeki sürümü oynar.
  const [prefs, setPrefs] = useState<TrailerPrefs>(defaultTrailerPrefs);
  useEffect(() => {
    loadTrailerPrefs().then(setPrefs);
  }, []);
  const prefKey = (r: Reel): keyof TrailerPrefs =>
    r.type === "anime" ? "anime" : "default";
  const chosenTrailer = (r: Reel) =>
    r.trailers?.length ? pickTrailer(r.trailers, prefs[prefKey(r)]) : null;
  /** Oynayacak video dikey mi (seçili fragman sürümü ya da reel'in videosu). */
  const isVertical = (r: Reel) => {
    const c = chosenTrailer(r);
    return !!(c ? c.vertical : r.vertical);
  };
  // İki akış: yatay (fragmanlar, sahneler, videosuz tanıtımlar) ve dikey (kısa videolar).
  const [feed, setFeed] = useState<"wide" | "tall">("wide");
  // Ekranda oynayacak video: fragmanın seçili dildeki sürümü.
  const allReels =
    rawReels?.map((r) => {
      const c = chosenTrailer(r);
      return c ? { ...r, youtubeId: c.key } : r;
    }) ?? null;
  const tallCount = (allReels ?? []).filter((r) => r.youtubeId && isVertical(r)).length;
  const wideCount = (allReels ?? []).length - tallCount;
  // Bir akış boşsa ve gelecek sayfa da yoksa diğeri gösterilir (sekme de gizlenir). Sayfa gelecekse boş akış
  // yükleniyor görünür ve sonraki sayfalar istenir (ilk sayfada hiç kısa video olmayabilir).
  const more = nextCursor !== null;
  const shownFeed =
    feed === "tall" ? (tallCount > 0 || more ? "tall" : "wide") : wideCount > 0 || more ? "wide" : "tall";
  const reels =
    allReels?.filter((r) => (shownFeed === "tall" ? !!r.youtubeId && isVertical(r) : !(r.youtubeId && isVertical(r)))) ??
    null;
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
  const loadingMore = useRef(false);
  const [active, setActive] = useState(0);
  // Sesli başlar; kullanıcı kapatabilir (iPhone izin vermezse oynatıcı sessize geçer).
  const [muted, setMuted] = useState(false);
  // Kısa videolar tam ekran: başlık, bilgiler ve düğme satırı gizlenir, video ekranı doldurur; kaydırma aynı.
  const [tallFull, setTallFull] = useState(false);
  // Kaydırma ipucu: oynatıcı dokunmayı kendisi aldığı için video üstünde kaydırma olmuyor; kaydırılacak boşlukta
  // (videonun dışında, YouTube kuralı gereği oynatıcının önünde değil) oynayan bir ok gösterilir. İlk kaydırmada
  // kalıcı olarak kapanır.
  const [hintDone, setHintDone] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(SWIPE_HINT_KEY)
      .then((v) => setHintDone(v === "1"))
      .catch(() => {});
  }, []);
  function swiped() {
    if (hintDone) return;
    setHintDone(true);
    AsyncStorage.setItem(SWIPE_HINT_KEY, "1").catch(() => {});
  }
  // Spoiler içerebilecek sahneler dokunulana kadar oynamaz; açılanlar (video anahtarı).
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const spoilerHidden = (r: Reel) => !!r.spoiler && !!r.youtubeId && !revealed.has(r.youtubeId);

  // Düzen (dikey ekran ölçüleriyle). YouTube kuralı: oynatıcının önünde katman olmaz; düğmeler ve yazılar videonun
  // dışında. Üstte başlık şeridi, altta yatay düğme satırı.
  const headerH = insets.top + 48;
  const rowH = 62;
  const bottomPad = insets.bottom + 10;
  const rowTop = pH - bottomPad - rowH;
  // Yatay video: tam genişlik 16:9; video + bilgiler (≈190 pt) başlık ile düğmeler arasında ortalanır.
  const wideH = (pW * 9) / 16;
  const wideTop = headerH + Math.max(4, (rowTop - headerH - wideH - 190) / 2);
  const wideFrame = { top: wideTop, left: 0, width: pW, height: wideH };
  // Dikey video (Shorts): başlık ile alttaki (başlık + düğmeler) arasını olabildiğince doldurur.
  const tallInfoH = 50;
  const tallAvailH = Math.max(
    0,
    tallFull ? pH - insets.bottom - 8 - headerH : rowTop - tallInfoH - 8 - headerH,
  );
  let tallH = tallAvailH;
  let tallW = (tallH * 9) / 16;
  // Kısa videoda oynatıcı dokunma alır (YouTube kuralı: işlevi ve bağlantıları engellenmez), kaydırma videonun
  // dışından: iki yanda başparmak sığacak boşluk kalsın. Tam ekranda video neredeyse tam genişlik; kaydırma için
  // videonun üstünde / altında boşluk kalır.
  const tallMaxW = pW * (tallFull ? 0.94 : 0.72);
  if (tallW > tallMaxW) {
    tallW = tallMaxW;
    tallH = (tallW * 16) / 9;
  }
  const tallFrame = {
    top: headerH + Math.max(0, (tallAvailH - tallH) / 2),
    left: (pW - tallW) / 2,
    width: tallW,
    height: tallH,
  };
  const frame = (vertical: boolean) => (vertical ? tallFrame : wideFrame);
  // Yatay ekranda video 16:9, olabildiğince büyük; iki yanda düğmeler ve başparmakla kaydırma için ~70 pt kalır
  // (video üstünde katman olmasın; YouTube denetimleri videoda).
  const lsW = Math.min(width - insets.left - insets.right - 140, ((windowHeight - 8) * 16) / 9);
  const lsH = (lsW * 9) / 16;
  // Tam ekran (pencere 90° döndürülmüş): video kısa kenarı doldurur (16:9), iki ucunda düğmeler ve kaydırma için
  // en az ~75 pt kalır.
  const fsW = Math.min(windowHeight - 150, (width * 16) / 9);
  const landscapeFrame = {
    position: "absolute" as const,
    left: (width - lsW) / 2,
    top: (windowHeight - lsH) / 2,
    width: lsW,
    height: lsH,
  };
  const [focused, setFocused] = useState(true);
  // Kaydırılırken oynatıcı gizlenir (sayfa kayarken yerinde asılı kalmasın), yerine kapak görünür.
  const [dragging, setDragging] = useState(false);
  const current = reels?.[active] ?? null;

  function switchFeed(next: "wide" | "tall") {
    if (next === shownFeed) return;
    tap();
    setFeed(next);
    setTallFull(false);
    setActive(0);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }
  /** Önceki / sonraki videoya geç (liste de kayar; yatayda gizli liste aynı yerde durur). */
  function go(delta: number) {
    const n = reels?.length ?? 0;
    const next = Math.min(Math.max(active + delta, 0), Math.max(n - 1, 0));
    if (next === active) return;
    setActive(next);
    listRef.current?.scrollToIndex({ index: next, animated: !landscape });
  }
  const [sharing, setSharing] = useState<Reel | null>(null);
  // Tam ekran (ekran yönü kilitliyken): video yan çevrilmiş olarak tüm ekranı kaplar (yalnızca yatay akış).
  const [fullscreen, setFullscreen] = useState<Reel | null>(null);
  // Telefon yan çevrilince elle açılan tam ekran penceresi kapanır (yatay görünüm kendisi tam ekran).
  if (landscape && fullscreen) setFullscreen(null);
  const listRef = useRef<FlatList<Reel>>(null);
  /** Tam ekrandan çıkmadan sonraki / önceki videoya geç (videosuz ve spoiler'ı gizli olanlar atlanır). */
  function fsGo(delta: 1 | -1) {
    if (!reels || !fullscreen) return;
    const cur = reels.findIndex((r) => r.mediaId === fullscreen.mediaId && r.youtubeId === fullscreen.youtubeId);
    let i = cur + delta;
    while (i >= 0 && i < reels.length && (!reels[i].youtubeId || spoilerHidden(reels[i]))) i += delta;
    if (cur < 0 || i < 0 || i >= reels.length) return;
    setFullscreen(reels[i]);
    setActive(i);
  }
  // Videonun üstünde kaydırma: yukarı = sonraki. Tam ekran penceresi 90° döndürülmüş olduğundan kullanıcının
  // "yukarı"sı orada ekranın sağı (x ekseni).
  // Videonun çevresindeki boşluk (YouTube denetimleri videoda kalır): yatay ekranda sağ / sol kenarlar, tam ekran
  // penceresinde videonun dışındaki her yer. Boşlukta kaydırma her zaman çalışır (oynatıcı dokunmaları tüketmez).

  /** Tam ekrandan çık: liste o an izlenen videoda dursun. */
  function closeFullscreen() {
    setFullscreen(null);
    listRef.current?.scrollToIndex({ index: active, animated: false });
  }

  // Ekran yönü: yalnızca yatay akışta (ve tam ekran penceresi kapalıyken) telefonu yan çevirmek serbest. Dikey akışta
  // ve Reels dışında uygulama hep dik.
  // Etkin video dikeyse (yanlışlıkla yatay akışa düşmüş olsa da) yine dik kalır.
  const allowRotate = focused && shownFeed === "wide" && !fullscreen && !(current && isVertical(current));
  // Yan çevrilmiş göründüğü halde dönmeye izin yoksa yeniden kilitlenir (kilit bir şekilde kaçarsa ekran geri döner).
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (allowRotate) unlockOrientation();
    else lockPortrait();
  }, [allowRotate, landscape]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      // iPhone sessize alınmışken de sesi açılabilsin (videolar uygulama içi web oynatıcıyla çalıyor).
      if (Platform.OS !== "web")
        setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
      return () => {
        setFocused(false);
        // Reels'ten çıkınca uygulama yine dik.
        if (Platform.OS !== "web") lockPortrait();
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (rawReels !== null) return;
      let cancelled = false;
      getReels()
        .then((r) => {
          if (cancelled) return;
          setReels(r.reels);
          setNextCursor(r.next);
        })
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

  // Kaydırdıkça sonraki sayfa: sona birkaç video kala istenir, gelenler listenin sonuna eklenir.
  const reelCount = reels?.length ?? 0;
  useEffect(() => {
    if (nextCursor === null || loadingMore.current || rawReels === null || reelCount - active > 4) return;
    loadingMore.current = true;
    getReels(nextCursor)
      .then((r) => {
        setReels((prev) => uniqueReels([...(prev ?? []), ...r.reels]));
        setNextCursor(r.next);
      })
      .catch(() => setNextCursor(null))
      .finally(() => {
        loadingMore.current = false;
      });
  }, [active, reelCount, nextCursor, rawReels]);

  // Ekranda gösterilen reel görüldü sayılır (birkaç gün yeniden gelmez).
  useEffect(() => {
    if (current && focused) markReelSeen(current);
  }, [current, focused]);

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
      if (first?.index != null) setActive(first.index);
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
  const slotVideo: [number | undefined, number | undefined] = [undefined, undefined];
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
          return rest.length ? [{ ...x, youtubeId: rest[0].key, trailers: rest }] : [];
        }
        return x.youtubeId === vid ? [] : [x];
      }),
    );
    if (code === "embed") reportBlockedVideo(mediaId, vid);
  }

  function openDetail(r: Reel) {
    if (r.creationId) router.push({ pathname: "/creation/[id]", params: { id: r.creationId } });
    else router.push({ pathname: "/media/[id]", params: { id: r.mediaId } });
  }

  /** Bir sayfanın düğme satırı (sayfayla birlikte kayar; satırdan da kaydırılabilir). */
  function actionsFor(item: Reel) {
    return (
      <View style={[styles.actionRow, { top: rowTop, height: rowH }]}>
        <Action
          icon={item.myStatus ? "checkmark-circle" : "add-circle-outline"}
          label={item.myStatus ? t("reels.inList") : libraryStatusLabel(mediaTypeOf(item), "planned")}
          onPress={() => toggleList(item)}
          on={!!item.myStatus}
        />
        <Action icon="paper-plane-outline" label={t("reels.send")} onPress={() => setSharing(item)} />
        <Action icon="information-circle-outline" label={t("reels.detail")} onPress={() => openDetail(item)} />
        {item.youtubeId && item.type !== "creation" ? (
          <Action
            icon="cut-outline"
            label={t("reels.makeClip")}
            onPress={() =>
              router.push({
                pathname: "/meme-new",
                params: { mediaId: item.mediaId, title: item.title, mode: "dub", video: item.youtubeId! },
              })
            }
          />
        ) : null}
        {item.youtubeId && isVertical(item) ? (
          <Action icon="expand-outline" label={t("reels.fullscreen")} onPress={() => setTallFull(true)} />
        ) : item.youtubeId && Platform.OS !== "web" ? (
          <Action icon="expand-outline" label={t("reels.fullscreen")} onPress={() => setFullscreen(item)} />
        ) : null}
        {(item.trailers?.length ?? 0) > 1 ? (
          <Action
            icon="language-outline"
            label={trailerLangLabel(chosenTrailer(item))}
            onPress={() => cycleTrailerLang(item)}
          />
        ) : null}
        {item.youtubeId ? (
          <Action
            icon={muted ? "volume-mute-outline" : "volume-high-outline"}
            label={muted ? t("reels.muted") : t("reels.sound")}
            onPress={() => setMuted((m) => !m)}
          />
        ) : null}
      </View>
    );
  }

  /** Sayfa: video (ya da kapak) yeri, bilgiler, düğmeler. Videonun dışındaki her yerden kaydırılır. */
  function renderPage(item: Reel) {
    const vertical = !!item.youtubeId && isVertical(item);
    const f = frame(vertical);
    const infoTop = f.top + f.height + 12;
    return (
      <View style={{ width: pW, height: pH }}>
        {item.posterUrl ? (
          <Image source={item.posterUrl} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={30} />
        ) : null}
        <View style={styles.dim} />
        <View style={[styles.video, f]}>
          {item.youtubeId ? (
            <>
              <Image source={ytThumb(item.youtubeId)} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Ionicons name="play-circle" size={56} color="rgba(255,255,255,0.85)" style={styles.playIcon} />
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
                    onPress={() => setRevealed((prev) => new Set(prev).add(item.youtubeId!))}
                  >
                    <Text style={styles.spoilerButtonText}>{t("reels.spoilerShow")}</Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          ) : item.posterUrl ? (
            // Videosuz tanıtım (kitap): kapak, kırpılmadan.
            <Image source={item.posterUrl} style={StyleSheet.absoluteFill} contentFit="contain" />
          ) : null}
        </View>

        {vertical && tallFull ? null : vertical ? (
          // Dikey: videonun altında tek satır başlık ve bilgi.
          <View style={[styles.tallInfo, { top: rowTop - tallInfoH - 4, height: tallInfoH }]}>
            <Text style={styles.tallTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {item.reason}
              {item.year ? ` · ${item.year}` : ""}
            </Text>
          </View>
        ) : (
          <View style={[styles.info, { top: infoTop, maxHeight: Math.max(0, rowTop - infoTop - 8) }]}>
            <View style={styles.reason}>
              <Ionicons name={SOURCE_ICON[item.source]} size={12} color={colors.text} />
              <Text style={styles.reasonText} numberOfLines={1}>
                {item.reason}
              </Text>
            </View>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.meta}>
              {item.type === "creation" ? t("reels.fromYou") : mediaTypeLabels()[item.type]}
              {item.year ? ` · ${item.year}` : ""}
              {item.videoKind ? ` · ${videoKindLabel(item.videoKind)}` : ""}
            </Text>
            {item.overview ? (
              <Text style={styles.overview} numberOfLines={item.youtubeId ? 5 : 8}>
                {item.overview}
              </Text>
            ) : null}
          </View>
        )}

        {vertical && tallFull ? null : actionsFor(item)}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {reels === null ? (
        <ActivityIndicator color={colors.accent} style={styles.center} />
      ) : reels.length === 0 && more ? (
        <ActivityIndicator color={colors.accent} style={styles.center} />
      ) : reels.length === 0 ? (
        <Text style={[styles.empty, styles.center]}>
          {error ? t("reels.loadFailed") : t("reels.noTrailers")}
        </Text>
      ) : (
        <View
          // Yatayda liste dikey ölçüleriyle yerinde kalır, yalnızca görünmez (dönüşte kayma olmasın).
          pointerEvents={landscape ? "none" : "auto"}
          style={
            landscape
              ? { position: "absolute", top: 0, left: 0, width: pW, height: pH, opacity: 0 }
              : StyleSheet.absoluteFill
          }
          onLayout={(e) => {
            if (landscape) return;
            const w = Math.round(e.nativeEvent.layout.width);
            const h = Math.round(e.nativeEvent.layout.height);
            if (pDims?.w === w && pDims?.h === h) return;
            setPDims({ w, h });
            // Yükseklik değişti: sayfa etkin videoya tam otursun.
            const i = active;
            if (i > 0) requestAnimationFrame(() => listRef.current?.scrollToIndex({ index: i, animated: false }));
          }}
        >
          <FlatList
            ref={listRef}
            data={reels}
            initialScrollIndex={active < reels.length ? active : 0}
            keyExtractor={reelKey}
            pagingEnabled
            scrollEnabled={!landscape}
            showsVerticalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={pH}
            getItemLayout={(_, index) => ({ length: pH, offset: pH * index, index })}
            onViewableItemsChanged={onViewable}
            onScrollBeginDrag={() => {
              setDragging(true);
              swiped();
            }}
            onMomentumScrollEnd={() => setDragging(false)}
            viewabilityConfig={{ itemVisiblePercentThreshold: 70 }}
            windowSize={3}
            renderItem={({ item }) => renderPage(item)}
          />
        </View>
      )}

      {/* Kaydırma ipucu (dik ekran): kısa videoda iki yandaki boşlukta, fragmanda videonun üstündeki boşlukta. */}
      {!hintDone && !landscape && !fullscreen && focused && current?.youtubeId && !dragging ? (
        isVertical(current) ? (
          <>
            <SwipeHint style={{ left: 0, top: tallFrame.top, width: tallFrame.left, height: tallFrame.height }} />
            <SwipeHint
              style={{
                left: tallFrame.left + tallFrame.width,
                top: tallFrame.top,
                width: pW - tallFrame.left - tallFrame.width,
                height: tallFrame.height,
              }}
            />
          </>
        ) : (
          <SwipeHint style={{ left: 0, top: headerH, width: pW, height: wideFrame.top - headerH }} row />
        )
      ) : null}

      {/* Yatay ekran: arka plandaki boşluk kaydırma alanı (videonun yanları); oynatıcı ve düğmeler üstte. */}
      {landscape ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <SwipePager
            axes="y"
            width={width}
            height={windowHeight}
            onSwipe={(d) => {
              swiped();
              go(d);
            }}
          />
          {!hintDone && current?.youtubeId ? (
            // Sol boşlukta, önceki düğmesinin üstünde.
            <SwipeHint
              style={{
                left: insets.left,
                top: 0,
                width: Math.max(0, landscapeFrame.left - insets.left),
                height: windowHeight / 2 - 64,
              }}
            />
          ) : null}
            {current ? (
              <>
                {/* Yatay denetimler videonun yanlarındaki boşlukta (video üstünde katman yok): solda önceki, sağda sonraki. */}
                <Pressable
                  onPress={() => go(-1)}
                  disabled={active === 0}
                  style={[
                    styles.lsSide,
                    { left: insets.left + 8, top: windowHeight / 2 - 60, opacity: active === 0 ? 0.3 : 1 },
                  ]}
                  accessibilityLabel={t("reels.previous")}
                >
                  <Ionicons name="chevron-back" size={34} color={colors.text} />
                </Pressable>
                <View style={[styles.lsSideRight, { right: insets.right + 8 }]} pointerEvents="box-none">
                  <Pressable
                    onPress={() => go(1)}
                    disabled={active >= (reels?.length ?? 1) - 1}
                    style={[styles.lsNext, { opacity: active >= (reels?.length ?? 1) - 1 ? 0.3 : 1 }]}
                    accessibilityLabel={t("reels.next")}
                  >
                    <Ionicons name="chevron-forward" size={34} color={colors.text} />
                  </Pressable>
                  <Text style={styles.landscapeCount}>
                    {active + 1} / {reels?.length ?? 0}
                  </Text>
                  {current.youtubeId ? (
                    <Pressable
                      onPress={() => setMuted((m) => !m)}
                      hitSlop={12}
                      accessibilityLabel={muted ? t("reels.soundOn") : t("reels.soundOff")}
                    >
                      <Ionicons name={muted ? "volume-mute" : "volume-high"} size={24} color={colors.text} />
                    </Pressable>
                  ) : null}
                </View>
              </>
            ) : null}
        </View>
      ) : null}

      {/* Yatay: etkin video tüm ekranı kaplar (oynatıcı aşağıda, aynı örnek); videosuzsa kapak. */}
      {landscape && current && !current.youtubeId && current.posterUrl ? (
        <Image source={current.posterUrl} style={landscapeFrame} contentFit="contain" pointerEvents="none" />
      ) : null}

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
                // Akış değişince oynatıcı yeniden kurulur (denetimler açılışta belirlenir).
                key={`player-${shownFeed}-${slot}`}
                // Etkin oynatıcı her zaman dokunma alır (YouTube kuralı); kaydırma videonun dışındaki alandan.
                pointerEvents={isActive ? "auto" : "none"}
                style={
                  !isActive
                    ? [styles.video, frame(isVertical(item)), styles.hidden]
                    : landscape
                      ? landscapeFrame
                      : [styles.video, frame(isVertical(item)), { opacity: dragging ? 0 : 1 }]
                }
              >
                <View style={StyleSheet.absoluteFill}>
                    <YouTubePlayer
                      videoId={vid}
                    // Denetimler her videoda açık: kısa videoda da durdurma / oynatma YouTube'un kendi düğmesiyle.
                    controls
                    standby={!isActive}
                    // YouTube'un üst şeridi (başlık, kanal) ve logosu kutunun dışında kalsın.
                    vertical={isVertical(item)}
                    captionLang={chosen ? captionFor(chosen.lang) : null}
                    muted={muted}
                    onAutoMuted={() => setMuted(true)}
                    // Video bitti: sıradakine geç (son videoysa baştan oynar).
                    onEnded={isActive ? () => go(1) : undefined}
                      onError={(code) => videoFailed(item.mediaId, vid, code)}
                    />
                </View>
              </View>
            );
          })
        : null}


      {landscape ? null : (
        <>
          {tallFull && shownFeed === "tall" ? (
            <Pressable
              onPress={() => setTallFull(false)}
              style={[styles.back, { top: insets.top + 8 }]}
              hitSlop={10}
              accessibilityLabel={t("reels.exitFullscreen")}
            >
              <Ionicons name="contract-outline" size={24} color={colors.text} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.a11y.back")}
              onPress={() => router.back()}
              style={[styles.back, { top: insets.top + 8 }]}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
          )}
          {tallFull && shownFeed === "tall" ? (
            current?.youtubeId ? (
              <Pressable
                onPress={() => setMuted((m) => !m)}
                style={[styles.feedTabs, { top: insets.top + 8 }]}
                hitSlop={10}
                accessibilityLabel={muted ? t("reels.soundOn") : t("reels.soundOff")}
              >
                <Ionicons name={muted ? "volume-mute" : "volume-high"} size={24} color={colors.text} />
              </Pressable>
            ) : null
          ) : (tallCount > 0 || more) && (wideCount > 0 || more) ? (
            <View style={[styles.feedTabs, { top: insets.top + 6 }]}>
              {(["wide", "tall"] as const).map((f) => (
                <Pressable key={f} onPress={() => switchFeed(f)} hitSlop={8} style={styles.feedTab}>
                  <Text style={[styles.feedTabText, shownFeed === f && styles.feedTabOn]}>
                    {f === "wide" ? t("reels.feedWide") : t("reels.feedTall")}
                  </Text>
                  {shownFeed === f ? <View style={styles.feedTabLine} /> : null}
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={[styles.heading, { top: insets.top + 12 }]}>Reels</Text>
          )}
          {/* Sonraki video: kaydırmadan da geçilebilsin (dikey videoda kaydırma alanı dar). */}
          {reels && active < reels.length - 1 ? (
            <Pressable
              onPress={() => go(1)}
              style={[styles.nextButton, { top: insets.top + 8 }]}
              hitSlop={10}
              accessibilityLabel={t("reels.next")}
            >
              <Ionicons name="chevron-down" size={26} color={colors.text} />
            </Pressable>
          ) : null}
        </>
      )}

      {sharing ? <ShareSheet reel={sharing} onClose={() => setSharing(null)} /> : null}

      <Modal
        visible={fullscreen !== null}
        animationType="fade"
        supportedOrientations={["portrait"]}
        onRequestClose={closeFullscreen}
      >
        <View style={styles.full}>
          {/* Videonun dışındaki her yer kaydırma alanı (telefon dik de tutulsa yan da). */}
          <SwipePager
            axes="xy"
            width={width}
            height={windowHeight}
            onSwipe={(d) => {
              swiped();
              fsGo(d);
            }}
          />
          {fullscreen?.youtubeId ? (
            // Yan çevrilmiş alan: içindeki düğmeler de döner, telefon yatayken doğru köşelerde durur.
            <View
              pointerEvents="box-none"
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
              {/* Video 16:9 sığdırılır; düğmeler yanlardaki boşlukta (YouTube kuralı: oynatıcının önünde katman olmaz). */}
              <View
                style={{
                  position: "absolute",
                  width: fsW,
                  height: (fsW * 9) / 16,
                  left: (windowHeight - fsW) / 2,
                  top: (width - (fsW * 9) / 16) / 2,
                }}
              >
                <YouTubePlayer
                  videoId={fullscreen.youtubeId}
                  controls
                  muted={muted}
                  onAutoMuted={() => setMuted(true)}
                  onEnded={() => fsGo(1)}
                />
              </View>
              {!hintDone ? (
                // Döndürülmüş pencerede videonun solundaki boşluk (köşelerdeki düğmelerin arası).
                <SwipeHint style={{ left: 0, top: 64, width: (windowHeight - fsW) / 2, height: width - 128 }} />
              ) : null}
              <Pressable
                onPress={() => fsGo(-1)}
                style={[styles.fullButton, styles.fullPrev]}
                hitSlop={12}
                accessibilityLabel={t("reels.previous")}
              >
                <Ionicons name="chevron-back" size={30} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => fsGo(1)}
                style={[styles.fullButton, styles.fullNext]}
                hitSlop={12}
                accessibilityLabel={t("reels.next")}
              >
                <Ionicons name="chevron-forward" size={30} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={closeFullscreen}
                style={[styles.fullButton, styles.fullClose]}
                hitSlop={12}
                accessibilityLabel={t("reels.exitFullscreen")}
              >
                <Ionicons name="contract-outline" size={26} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => setMuted((m) => !m)}
                style={[styles.fullButton, styles.fullMute]}
                hitSlop={12}
                accessibilityLabel={muted ? t("reels.soundOn") : t("reels.soundOff")}
              >
                <Ionicons name={muted ? "volume-mute" : "volume-high"} size={24} color={colors.text} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const SWIPE_HINT_KEY = "reels.swipeHintDone";

/**
 * Kaydırma ipucu: verilen boşluğun ortasında yukarı doğru oynayan çift ok ve "Kaydır" yazısı. Dokunmaları almaz
 * (kaydırma alttaki alana geçer); oynatıcının önüne konmaz, yalnızca videonun dışındaki boşlukta durur.
 */
function SwipeHint({ style, row = false }: { style: ViewStyle; row?: boolean }) {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [8, -8] });
  return (
    <View pointerEvents="none" style={[styles.hint, style, row && styles.hintRow]}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        <Ionicons name="chevron-up" size={22} color={colors.text} style={styles.hintChevron} />
        <Ionicons name="chevron-up" size={22} color={colors.text} style={styles.hintChevron} />
      </Animated.View>
      <Text style={styles.hintText}>{t(row ? "reels.swipeHintLong" : "reels.swipeHint")}</Text>
    </View>
  );
}

/**
 * Görünmez sayfalayıcı: videonun çevresindeki boşlukta kaydırarak geçiş. iOS'un kendi kaydırma görünümü (sayfalı,
 * 3 sayfa, hep ortada durur): kaydırma bitince hangi yana gidildiyse önceki / sonraki video açılır ve sayfalayıcı
 * sessizce ortaya döner. JS dokunma algılaması (PanResponder, gesture-handler) bu ekranda telefonda tetiklenmiyordu;
 * yerel kaydırma görünümü dikey akıştaki liste gibi her zaman çalışır. Oynatıcı ve düğmeler bunun üstünde durur.
 * axes "y": yukarı kaydırma = sonraki. "xy": ayrıca yatay (tam ekran penceresi 90° döndürülmüş: telefonu yan tutanın
 * "yukarı"sı ekranın sağı, yani sağa kaydırma = sonraki).
 */
function SwipePager({
  axes,
  width,
  height,
  onSwipe,
}: {
  axes: "y" | "xy";
  width: number;
  height: number;
  onSwipe: (delta: 1 | -1) => void;
}) {
  const vRef = useRef<ScrollViewInstance>(null);
  const hRef = useRef<ScrollViewInstance>(null);
  const vertical = (
    <ScrollView
      ref={vRef}
      style={{ width, height }}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      contentOffset={{ x: 0, y: height }}
      onMomentumScrollEnd={(e) => {
        const page = Math.round(e.nativeEvent.contentOffset.y / height);
        if (page === 1) return;
        // Parmak yukarı (içerik aşağı kaydı) = sonraki.
        onSwipe(page === 2 ? 1 : -1);
        vRef.current?.scrollTo({ y: height, animated: false });
      }}
    >
      <View style={{ width, height: height * 3 }} />
    </ScrollView>
  );
  if (axes === "y") return <View style={StyleSheet.absoluteFill}>{vertical}</View>;
  return (
    <ScrollView
      ref={hRef}
      style={StyleSheet.absoluteFill}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: width, y: 0 }}
      onMomentumScrollEnd={(e) => {
        const page = Math.round(e.nativeEvent.contentOffset.x / width);
        if (page === 1) return;
        // Parmak sağa (içerik sola kaydı, sayfa 0) = sonraki.
        onSwipe(page === 0 ? 1 : -1);
        hRef.current?.scrollTo({ x: width, animated: false });
      }}
    >
      <View style={{ width, height }} />
      {vertical}
      <View style={{ width, height }} />
    </ScrollView>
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
      hitSlop={4}
    >
      <Ionicons name={icon} size={26} color={on ? colors.accent : colors.text} />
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
    backgroundColor: "#000",
    justifyContent: "center",
    overflow: "hidden",
  },
  playIcon: { alignSelf: "center" },
  playOverlay: { flex: 1, alignItems: "center", justifyContent: "center" },
  pauseDim: { backgroundColor: "rgba(0,0,0,0.35)" },
  info: { position: "absolute", left: 16, right: 16, gap: 6, overflow: "hidden" },
  tallInfo: { position: "absolute", left: 16, right: 16, justifyContent: "center", gap: 2 },
  tallTitle: { color: colors.text, fontSize: 17, fontWeight: "900" },
  actionRow: {
    position: "absolute",
    left: 6,
    right: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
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
  landscapeSide: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    gap: 22,
  },
  landscapeCount: {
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
  fullPrev: { top: 16, left: 24 },
  fullNext: { bottom: 16, left: 24 },
  action: { alignItems: "center", gap: 3, flex: 1, maxWidth: 76 },
  actionText: { color: colors.text, fontSize: 10.5, fontWeight: "700" },
  nextButton: { position: "absolute", right: 12, padding: 4 },
  hint: { position: "absolute", alignItems: "center", justifyContent: "center", gap: 4, opacity: 0.85 },
  hintRow: { flexDirection: "row", gap: 8 },
  hintChevron: { marginVertical: -7 },
  hintText: { color: colors.text, fontSize: 12, fontWeight: "600" },
  lsSide: { position: "absolute", height: 120, width: 56, alignItems: "center", justifyContent: "center" },
  lsSideRight: { position: "absolute", top: 0, bottom: 0, width: 56, alignItems: "center", justifyContent: "center", gap: 22 },
  lsNext: { paddingVertical: 24, alignItems: "center" },
  back: { position: "absolute", left: 12, padding: 4 },
  feedTabs: { position: "absolute", alignSelf: "center", flexDirection: "row", gap: 22 },
  feedTab: { alignItems: "center", paddingVertical: 4 },
  feedTabText: { color: colors.textMuted, fontSize: 16, fontWeight: "800" },
  feedTabOn: { color: colors.text },
  feedTabLine: { marginTop: 4, width: 22, height: 3, borderRadius: 2, backgroundColor: colors.text },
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
