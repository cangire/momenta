import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setAudioModeAsync } from "expo-audio";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { YouTubePlayer } from "@/components/youtube-player";
import { colors } from "@/constants/colors";
import { removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { lockPortrait, unlockOrientation } from "@/lib/orientation";
import {
  getReels,
  markReelSeen,
  type ReelsCursor,
  uniqueReels,
  reelKey,
  reportBlockedVideo,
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
import { Action } from "@/components/reels/action";
import { mediaTypeOf, releaseTarget, SOURCE_ICON, ytThumb, type OnViewable } from "@/components/reels/helpers";
import { ShareSheet } from "@/components/reels/share-sheet";
import { styles } from "@/components/reels/styles";
import { SWIPE_HINT_KEY, SwipeHint } from "@/components/reels/swipe-hint";
import { SwipePager } from "@/components/reels/swipe-pager";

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
  // Hep sesli başlar; ses düzeyi telefonun tuşlarıyla. iPhone sesli başlatmaya izin vermezse oynatıcı sessize geçer,
  // o zaman "Sesi aç" düğmesi görünür.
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
  const tallMaxW = pW * (tallFull ? 0.94 : 0.64);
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
        {/* Ses düzeyi telefonun tuşlarıyla; düğme yalnızca iPhone sesli başlatmayı reddedip sessize geçtiyse. */}
        {item.youtubeId && muted ? (
          <Action icon="volume-mute-outline" label={t("reels.soundOn")} onPress={() => setMuted(false)} />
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

        {vertical && !tallFull ? (
          // Kısa videoda yan boşluklar: solda önceki, sağda sonraki (dokununca geçer; kaydırma da çalışır).
          <>
            <Pressable
              onPress={() => go(-1)}
              disabled={active === 0}
              style={[styles.gutter, { left: 0, top: f.top, width: f.left, height: f.height }]}
              accessibilityLabel={t("reels.previous")}
            >
              <Ionicons name="chevron-up" size={30} color={colors.text} style={{ opacity: active === 0 ? 0.25 : 0.85 }} />
            </Pressable>
            <Pressable
              onPress={() => go(1)}
              style={[styles.gutter, { left: f.left + f.width, top: f.top, width: pW - f.left - f.width, height: f.height }]}
              accessibilityLabel={t("reels.next")}
            >
              <Ionicons name="chevron-down" size={30} color={colors.text} style={{ opacity: 0.85 }} />
            </Pressable>
          </>
        ) : null}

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
            // Parmak kalkınca hedef sayfa belli: video, kayma animasyonu bitmeden başlasın.
            onScrollEndDrag={(e) => {
              const n = e.nativeEvent;
              setActive(
                releaseTarget(n.contentOffset.y, active, n.targetContentOffset?.y, pH, (reels?.length ?? 1) - 1),
              );
            }}
            onMomentumScrollEnd={(e) => {
              setDragging(false);
              const i = Math.round(e.nativeEvent.contentOffset.y / pH);
              if (reels && i >= 0 && i < reels.length) setActive(i);
            }}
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
                  {current.youtubeId && muted ? (
                    <Pressable
                      onPress={() => setMuted(false)}
                      hitSlop={12}
                      accessibilityLabel={t("reels.soundOn")}
                    >
                      <Ionicons name="volume-mute" size={24} color={colors.text} />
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
            current?.youtubeId && muted ? (
              <Pressable
                onPress={() => setMuted(false)}
                style={[styles.feedTabs, { top: insets.top + 8 }]}
                hitSlop={10}
                accessibilityLabel={t("reels.soundOn")}
              >
                <Ionicons name="volume-mute" size={24} color={colors.text} />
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
              {muted ? (
                <Pressable
                  onPress={() => setMuted(false)}
                  style={[styles.fullButton, styles.fullMute]}
                  hitSlop={12}
                  accessibilityLabel={t("reels.soundOn")}
                >
                  <Ionicons name="volume-mute" size={24} color={colors.text} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
