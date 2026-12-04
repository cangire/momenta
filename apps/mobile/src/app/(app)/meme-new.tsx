import Ionicons from "@expo/vector-icons/Ionicons";
import type { SearchResult } from "@momenta/shared";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { CropBox } from "@/components/crop-box";
import { MemeCanvas, TEXT_COLORS, type MemeLayer } from "@/components/meme-canvas";
import { TimedOverlayEditor } from "@/components/timed-overlay-editor";
import type { TimedOverlay } from "@/components/timed-overlays";
import {
  BADGES,
  CROPS,
  FILTERS,
  FONT_KEYS,
  FRAMES,
  TEMPLATES,
  type EditorTemplate,
  type FilterKey,
} from "@/lib/editor-presets";
import { getMembershipStatus, isActive } from "@/lib/purchases";
import { DubEditor, type Dub } from "@/components/dub-editor";
import { MediaLinkPicker } from "@/components/media-link-picker";
import { LazyOwnVideoEditor } from "@/components/own-video-lazy";
import type { OwnDub } from "@/components/own-video-dub";
import { CaptionBand, captionFontStyle, captionText, MemeView } from "@/components/meme-view";
import { VoiceRecorder, type VoiceTake } from "@/components/voice-recorder";
import { colors } from "@/constants/colors";
import { createMeme, getMediaImages, uploadMemeImage, type MemeImageChoice, type MemeVideoChoice } from "@/lib/memes";
import { useMemeFonts } from "@/lib/meme-fonts";
import { isKlipyUrl, klipyCustomerId, klipyShared } from "@/lib/klipy";
import { primeMemeAudio, primeMemeCaption, primeMemeFx, uploadMemeAudio } from "@/lib/meme-audio";
import { applyMemeAiOps, askMemeAi } from "@/lib/meme-ai";
import {
  ANIMS,
  BUBBLE_COLORS,
  BUBBLE_SHAPES,
  BUBBLES,
  CAPTION_ALIGNS,
  CAPTION_BGS,
  CAPTION_FONTS,
  DEFAULT_CAPTION,
  type CaptionStyle,
  type CropRegion,
} from "@/lib/meme-fx";
import { captureView, captureViewBase64, snapshotAvailable, type ViewHandle } from "@/lib/snapshot";
import { uploadMemeVideo, videoAvailable, videoStills } from "@/lib/video";
import { useAuth } from "@/providers/auth-provider";
import { success } from "@/lib/haptics";
import { t, type TKey, serverMessage } from "@/lib/i18n";

const STICKERS = [
  "😂",
  "🔥",
  "💀",
  "😭",
  "👀",
  "❤️",
  "💯",
  "🤡",
  "😎",
  "🙏",
  "🍿",
  "🎮",
  "📚",
  "🎬",
  "⭐",
  "👑",
  "🤯",
  "😡",
  "🥲",
  "👍",
];
type Mode = "image" | "dub" | "own";
const MODE_LABEL: Record<Mode, TKey> = { image: "memeNew.modeImage", dub: "memeNew.modeDub", own: "memeNew.modeOwn" };
const MODE_ICON = { image: "image-outline", dub: "film-outline", own: "videocam-outline" } as const;
let layerSeq = 0;
/** Kesit kapağı: YouTube'un hazır kareleri (varsayılan + videonun üç noktası). */
const YT_COVERS = ["hqdefault", "hq1", "hq2", "hq3"];
/** Kendi videonda kapak: baş / orta / son kare. */
const OWN_COVERS = [0, 0.5, 1];
const newId = () => `l${++layerSeq}`;

type Picked = MemeImageChoice & {
  local?: { uri: string; mimeType: string };
  blank?: string;
  /** KLIPY GIF'i: yüklenmez, adresi olduğu gibi kullanılır; Klipy'ye paylaşım bildirilir. */
  klipy?: { slug: string; q: string };
};

/**
 * Meme yapıcı: içeriğin sahne karelerinden birini (ya da galeriden kendi resmini / GIF'ini) seç; üstüne istediğin
 * yere yazı, çıkartma ve fotoğraf (ör. kendini) ekle, sürükle / iki parmakla büyüt-döndür. Paylaşırken katmanlar
 * görsele basılır. GIF'lerde (hareket bozulmasın) klasik üst / alt yazı.
 */
/** Paylaşınca akışa: kişi attığını en üstte görür (meme sayfası yorumlarıyla "gönderilmemiş" gibi duruyordu). */
function goPosted(id: string) {
  router.dismissTo({ pathname: "/feed", params: { posted: id } });
}

export default function MemeNewScreen() {
  const insets = useSafeAreaInsets();
  // `image`: editör bu kareyle açılsın (ör. "aynı sahne" sayfasından).
  // `sound…`: başka bir memenin sesiyle ("Bu sesi kullan") açıldı.
  // `mode`: kesit olarak açıldı ("dub": fragman kesiti, "own": kendi videon).
  const {
    mediaId,
    title,
    image,
    sound,
    soundRate,
    soundMs,
    soundBy,
    mode: modeParam,
    video: videoParam,
    soundSpoiler,
    gifSlug,
    gifUrl,
    gifAspect,
    gifQuery,
  } = useLocalSearchParams<{
    /** GIF'ler ekranından (KLIPY) seçilen GIF: üstüne yazı şeridi eklenip paylaşılır. */
    gifSlug?: string;
    gifUrl?: string;
    gifAspect?: string;
    gifQuery?: string;
    /** Kullanılan ses spoiler işaretli bir memeden. */
    soundSpoiler?: string;
    /** Reels'teki sahneden "Kesit yap": bu video seçili açılır. */
    video?: string;
    mode?: string;
    mediaId?: string;
    title?: string;
    image?: string;
    sound?: string;
    soundRate?: string;
    soundMs?: string;
    soundBy?: string;
  }>();
  const preset = sound
    ? {
        take: { uri: sound, rate: Number(soundRate) || 1, ms: Number(soundMs) || 15_000 },
        label: soundBy || "meme",
      }
    : null;
  const { session } = useAuth();
  const [images, setImages] = useState<MemeImageChoice[] | null>(null);
  const [picked, setPicked] = useState<Picked | null>(() =>
    gifSlug && isKlipyUrl(gifUrl)
      ? { url: gifUrl!, aspect: Number(gifAspect) || 1, klipy: { slug: gifSlug, q: gifQuery ?? "" } }
      : null,
  );
  const [top, setTop] = useState("");
  // Kesitin yazısı (videonun üstünde yorum gibi; oynatıcının dışında gösterilir).
  const [caption, setCaption] = useState("");
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(DEFAULT_CAPTION);
  const memeFonts = useMemeFonts();
  // Kesitte videonun kendi sesi (kapatılmadıkça açık).
  const [clipSound, setClipSound] = useState(true);
  const [bottom, setBottom] = useState("");
  const [layers, setLayers] = useState<MemeLayer[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const canvasRef = useRef<ViewHandle>(null);
  const [spoiler, setSpoiler] = useState(false);
  const [voice, setVoice] = useState<VoiceTake | null>(() => preset?.take ?? null);
  // Sahne dublajı: içeriğin videosundan bir kesit + seslendirme.
  const [videos, setVideos] = useState<MemeVideoChoice[]>([]);
  const [mode, setMode] = useState<Mode>(modeParam === "dub" || modeParam === "own" ? modeParam : "image");
  const [dub, setDub] = useState<Dub | null>(null);
  // Kendi videon: galeriden video + seslendirme.
  const [own, setOwn] = useState<OwnDub | null>(null);
  // Kaynak spoiler'lıysa (spoiler olabilecek sahne / kare, spoiler işaretli memenin sesi) işaret zorunlu; sunucu da
  // aynı kuralla kaydeder.
  const dubVideo = videos.find((v) => v.key === (dub?.youtubeId ?? videos[0]?.key));
  // Nedeni kullanıcıya açıkça söylenir: Reels'teki spoiler'lı sahne mi, spoiler işaretli paylaşımın sesi mi.
  const spoilerReason: "scene" | "sound" | null =
    (mode === "image" && picked?.spoiler) || (mode === "dub" && dubVideo?.spoiler)
      ? "scene"
      : soundSpoiler === "1"
        ? "sound"
        : null;
  const forcedSpoiler = spoilerReason !== null;

  // İçerik sayfasından gelinmediyse (Sizden gelenler) kullanıcı memeyi bir içeriğe bağlayabilir.
  const [linked, setLinked] = useState<SearchResult | null>(null);
  const linkedMediaId = mediaId ?? linked?.id ?? null;
  const modes: Mode[] = [
    "image",
    ...(videos.length > 0 ? (["dub"] as const) : []),
    ...(videoAvailable ? (["own"] as const) : []),
  ];
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Gelişmiş editör (Üretici): filtre, çerçeve, kırpma oranı; seçili yazıda yazı tipi / hizalama / saydamlık.
  const [filter, setFilter] = useState<FilterKey>("none");
  const [frame, setFrame] = useState<string | null>(null);
  const [crop, setCrop] = useState<number | null>(null);
  const [pro, setPro] = useState(false);
  // Videolu memede (kesit / kendi videon): zamanlı yazılar ve kapak seçimi.
  const [overlays, setOverlays] = useState<TimedOverlay[]>([]);
  const [cover, setCover] = useState(0);
  useEffect(() => {
    if (!session) return;
    getMembershipStatus(session.user.id)
      .then((m) => setPro(isActive(m.creatorUntil)))
      .catch(() => {});
  }, [session]);
  // Serbest kırpma (yapay zekâ ya da kırpma kutusu): seçili görsele ait; görsel değişince geçersiz.
  const [regionFor, setRegionFor] = useState<{ url: string; r: CropRegion } | null>(null);
  const region = picked && !picked.blank && regionFor?.url === picked.url ? regionFor.r : null;
  const setRegion = (r: CropRegion | null) => setRegionFor(r && picked ? { url: picked.url, r } : null);
  const [cropEditing, setCropEditing] = useState(false);
  const canvasAspect = region && picked ? (picked.aspect * region.w) / region.h : (crop ?? picked?.aspect ?? 1);
  // Paylaşırken resme basılmayacak (animasyonlu) katmanlar.
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  // Yapay zekâ komutu, son cevabı ve geri alma geçmişi.
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiHistory, setAiHistory] = useState<{ layers: MemeLayer[]; region: CropRegion | null }[]>([]);

  useEffect(() => {
    // İçeriğe bağlı olmayan (Sizden gelenler) meme: yalnızca galeriden.
    if (!mediaId) return;
    let cancelled = false;
    getMediaImages(mediaId)
      .then(({ images: list, videos: vids }) => {
        if (cancelled) return;
        setImages(list);
        setVideos(vids);
        // Reels'ten bir sahneyle gelindiyse o video seçili; spoiler olabilecek sahnede spoiler işareti açık.
        const start = (videoParam && vids.find((v) => v.key === videoParam)) || vids[0];
        if (videoParam && start?.key === videoParam)
          setDub((d) => d ?? { youtubeId: videoParam, start: 0, end: 0, take: null });
        if (start?.spoiler && modeParam === "dub") setSpoiler(true);
        setPicked((p) => p ?? list.find((i) => i.url === image) ?? list[0] ?? null);
      })
      .catch(() => !cancelled && setImages([]));
    return () => {
      cancelled = true;
    };
  }, [mediaId, image, videoParam, modeParam]);

  async function pickFromGallery() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      // GIF'ler GIF olarak kalsın (iOS aksi halde JPEG'e çevirebiliyor).
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    const mimeType = a.mimeType ?? "image/jpeg";
    if ((a.fileSize ?? 0) > 5 * 1024 * 1024) {
      setError(t("memeNew.imageTooBig"));
      return;
    }
    setError(null);
    setPicked({
      url: a.uri,
      aspect: a.width && a.height ? a.width / a.height : 1,
      local: { uri: a.uri, mimeType },
    });
  }

  const isGif = picked?.local?.mimeType === "image/gif" || !!picked?.klipy;
  const klipyPick = mode === "image" ? (picked?.klipy ?? null) : null;
  // Yazı şeridi: kesitte ve KLIPY GIF'inde (yazı medyanın üstüne değil, şeride yazılır).
  const captionOn = (mode === "dub" && !!dub) || !!klipyPick;
  const current = layers.find((l) => l.id === selected) ?? null;

  function addLayer(l: Omit<MemeLayer, "id" | "x" | "y" | "rotation"> & Partial<MemeLayer>) {
    const layer: MemeLayer = { x: 0.5, y: 0.5, rotation: 0, ...l, id: newId() };
    setLayers((prev) => [...prev, layer]);
    setSelected(layer.id);
  }
  function update(patch: Partial<MemeLayer>) {
    if (!current) return;
    setLayers((prev) => prev.map((l) => (l.id === current.id ? { ...l, ...patch } : l)));
  }
  function removeCurrent() {
    setLayers((prev) => prev.filter((l) => l.id !== selected));
    setSelected(null);
  }
  function bringFront() {
    if (!current) return;
    setLayers((prev) => [...prev.filter((l) => l.id !== current.id), current]);
  }
  function addClassic() {
    const a: MemeLayer = {
      id: newId(),
      kind: "text",
      text: t("memeNew.topText"),
      x: 0.5,
      y: 0.1,
      size: 0.09,
      rotation: 0,
    };
    const b: MemeLayer = {
      id: newId(),
      kind: "text",
      text: t("memeNew.bottomText"),
      x: 0.5,
      y: 0.9,
      size: 0.09,
      rotation: 0,
    };
    setLayers((prev) => [...prev, a, b]);
    setSelected(a.id);
  }

  function applyTemplate(tpl: EditorTemplate) {
    if (tpl.key !== "classic" && !pro) {
      setError(t("editor.locked"));
      return;
    }
    if (tpl.background) {
      setPicked({ url: "", aspect: tpl.aspect ?? 1, blank: tpl.background });
      setCrop(null);
    } else if (!picked || picked.blank) {
      setError(t("memeNew.pickFromGallery"));
      return;
    }
    setError(null);
    const made = tpl.layers((k) => t(k)).map((l) => ({ ...l, id: newId() }));
    setLayers(tpl.background ? made : (prev) => [...prev, ...made]);
    setSelected(made[0]?.id ?? null);
  }

  function addBadge(label: string, color: string) {
    if (!pro) {
      setError(t("editor.locked"));
      return;
    }
    addLayer({ kind: "text", text: label, boxed: true, color, size: 0.06, y: 0.15 });
  }

  /** Hikâye: 9:16 görsel olarak paylaş (iOS paylaşım sayfası; Instagram / WhatsApp hikâyesine gönderilebilir). */
  async function runAi() {
    const command = aiText.trim();
    if (!picked || command.length < 2 || aiBusy) return;
    setAiBusy(true);
    setAiReply(null);
    setError(null);
    setSelected(null);
    try {
      let imageBase64: string | undefined;
      let imageUrl: string | undefined;
      // Yapay zekâ tuvali (kırpılmış hâli ve katmanlarıyla) görür; olmazsa (web / eski sürüm) görselin adresini.
      if (snapshotAvailable && canvasRef.current) {
        await new Promise((r) => setTimeout(r, 80));
        const w = 768;
        imageBase64 = await captureViewBase64(canvasRef.current, w, w / canvasAspect);
      } else if (/^https:\/\//.test(picked.url)) {
        imageUrl = picked.url;
      } else {
        throw new Error(t("memeFx.aiNeedSnapshot"));
      }
      const res = await askMemeAi({ command, imageBase64, imageUrl, aspect: canvasAspect, layers });
      setAiHistory((h) => [...h.slice(-9), { layers, region }]);
      const next = applyMemeAiOps(res.ops, { layers, region: picked.blank ? null : region }, newId, !imageBase64);
      setLayers(next.layers);
      if (!picked.blank) setRegion(next.region);
      if (next.region) setCrop(null);
      setSelected(next.selected);
      setAiReply(res.reply);
      setAiText("");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("memeFx.aiFailed"));
    } finally {
      setAiBusy(false);
    }
  }

  function undoAi() {
    const last = aiHistory[aiHistory.length - 1];
    if (!last) return;
    setAiHistory((h) => h.slice(0, -1));
    setLayers(last.layers);
    setRegion(last.region);
    setSelected(null);
    setAiReply(null);
  }

  async function shareStory() {
    if (!canvasRef.current) return;
    setSelected(null);
    try {
      await new Promise((r) => setTimeout(r, 80));
      const uri = await captureView(canvasRef.current);
      await Share.share({ url: uri });
    } catch {
      setError(t("editor.shareStoryFailed"));
    }
  }

  async function addPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      allowsEditing: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    addLayer({ kind: "image", uri: a.uri, aspect: a.width && a.height ? a.width / a.height : 1, size: 0.35 });
  }

  /** Seslendirme varsa yükle; paylaşılan memeye bağlanacak bilgiyi döner. */
  async function uploadVoice(userId: string) {
    if (!voice) return null;
    const url = await uploadMemeAudio(userId, voice.uri);
    return { url, rate: voice.rate, ms: voice.ms };
  }

  async function shareComposed() {
    if (cropEditing) {
      // Kırpma kutusu açıkken tuval çizili değil: kapat, bir kare bekle.
      setCropEditing(false);
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!picked || !session || !canvasRef.current) return;
    if (layers.length === 0 && !voice) {
      setError(t("memeNew.needContent"));
      return;
    }
    setSaving(true);
    setError(null);
    setSelected(null);
    // Animasyonlu katmanlar resme basılmaz; memenin üstünde oynamak üzere ayrıca kaydedilir (en fazla 12).
    const animated = layers.filter((l) => l.anim && l.kind !== "image").slice(0, 12);
    const fx: TimedOverlay[] = animated.map((l) => ({
      kind: l.kind === "bubble" ? "bubble" : l.kind === "sticker" ? "sticker" : "text",
      text: l.text ?? "",
      color: l.color,
      boxed: l.boxed,
      x: l.x,
      y: l.y,
      size: l.size,
      rotation: Math.round(l.rotation),
      anim: l.anim,
      bubble: l.bubble,
      shape: l.shape,
      start: 0,
      end: 0,
    }));
    setHiddenIds(animated.map((l) => l.id));
    try {
      // Seçim çerçevesi kalksın diye bir kare bekle, sonra tuvalin resmini çek.
      await new Promise((r) => setTimeout(r, 80));
      let uri: string;
      try {
        uri = await captureView(canvasRef.current);
      } catch {
        setError(t("memeNew.needNewVersion"));
        setSaving(false);
        return;
      } finally {
        setHiddenIds([]);
      }
      const imageUrl = await uploadMemeImage(session.user.id, uri, "image/jpeg");
      const audio = await uploadVoice(session.user.id);
      const id = await createMeme({
        // Kaynak sahne: içeriğin karesi (galeriden seçildiyse yerel dosya; o zaman gruplanmaz).
        scene: picked.local || picked.blank ? null : picked.url,
        mediaId: linkedMediaId,
        imageUrl,
        aspect: canvasAspect,
        topText: "",
        bottomText: "",
        hasSpoiler: spoiler || forcedSpoiler,
        audio,
        overlays: fx,
      });
      primeMemeAudio(id, audio ? { url: audio.url, rate: audio.rate } : null);
      primeMemeFx(id, fx);
      success();
      goPosted(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(
        /sınır|kullanılamaz|limit|can.t be used/i.test(msg)
          ? serverMessage(msg)
          : `${t("memeNew.shareFailed")}${__DEV__ && msg ? ` (${msg})` : ""}`,
      );
      setSaving(false);
    }
  }

  async function shareDub() {
    if (!session || !dub) return;
    if (dub.end <= dub.start) {
      setError(t("memeNew.pickClipFirst"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Seslendirme isteğe bağlı: yoksa kesit YouTube'un kendi sesiyle oynar.
      const url = dub.take ? await uploadMemeAudio(session.user.id, dub.take.uri) : null;
      const audio = dub.take && url ? { url, rate: dub.take.rate, ms: dub.take.ms } : null;
      const clip = { youtubeId: dub.youtubeId, start: dub.start, end: dub.end };
      const id = await createMeme({
        scene: `yt:${dub.youtubeId}:${Math.round(dub.start)}`,
        mediaId: linkedMediaId,
        // Kapak: videonun küçük resmi (16:9 kutuda kırpılınca siyah şeritler kalkar).
        imageUrl: `https://i.ytimg.com/vi/${dub.youtubeId}/${YT_COVERS[cover] ?? "hqdefault"}.jpg`,
        aspect: 16 / 9,
        topText: caption,
        bottomText: "",
        hasSpoiler: spoiler || forcedSpoiler,
        audio,
        clip,
        clipSound,
        captionStyle: caption.trim() ? captionStyle : null,
      });
      primeMemeAudio(id, { url, rate: audio?.rate ?? 1, clip, clipSound, captionStyle });
      success();
      goPosted(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(
        /sınır|kullanılamaz|limit|can.t be used/i.test(msg)
          ? serverMessage(msg)
          : `${t("memeNew.shareFailed")}${__DEV__ && msg ? ` (${msg})` : ""}`,
      );
      setSaving(false);
    }
  }

  async function shareOwn() {
    if (!session || !own) return;
    if (!own.take) {
      setError(t("memeNew.dubVideoFirst"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const uid = session.user.id;
      // Kapak ve yapay zekâ denetimi için videodan kareler; video, kareler ve ses yüklenir.
      const stills = await videoStills(own.uri, own.durationMs);
      const [videoUrl, audioUrl, ...frames] = await Promise.all([
        uploadMemeVideo(uid, own.uri),
        uploadMemeAudio(uid, own.take.uri),
        ...stills.frames.map((f) => uploadMemeImage(uid, f, "image/jpeg")),
      ]);
      const audio = { url: audioUrl, rate: own.take.rate, ms: own.take.ms };
      const id = await createMeme({
        mediaId: linkedMediaId,
        imageUrl: frames[Math.round((OWN_COVERS[cover] ?? 0) * (frames.length - 1))] ?? frames[0],
        aspect: own.width / own.height,
        topText: "",
        bottomText: "",
        hasSpoiler: spoiler || forcedSpoiler,
        audio,
        video: { url: videoUrl, frames },
        overlays: pro ? overlays : null,
        // Aynı videodan yapılan memeler tek sahne (dosya her seçişte yeniden kodlandığı için adresler farklı).
        scene: `own:${uid}:${own.source}`,
      });
      primeMemeAudio(id, { url: audioUrl, rate: audio.rate, video: videoUrl });
      success();
      goPosted(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(
        /sınır|kullanılamaz|seslendirme|limit|can.t be used|dub/i.test(msg)
          ? serverMessage(msg)
          : `${t("memeNew.shareFailed")}${__DEV__ && msg ? ` (${msg})` : ""}`,
      );
      setSaving(false);
    }
  }

  async function shareKlipy(url: string, aspect: number, k: { slug: string; q: string }) {
    if (!session) return;
    setSaving(true);
    setError(null);
    try {
      const audio = await uploadVoice(session.user.id);
      const id = await createMeme({
        scene: `klipy:${k.slug}`,
        mediaId: linkedMediaId,
        imageUrl: url,
        aspect,
        topText: caption,
        bottomText: "",
        hasSpoiler: spoiler || forcedSpoiler,
        audio,
        captionStyle: caption.trim() ? captionStyle : null,
      });
      klipyShared("gifs", k.slug, klipyCustomerId(session.user.id), k.q);
      primeMemeAudio(id, audio ? { url: audio.url, rate: audio.rate } : null);
      primeMemeCaption(id, caption.trim() ? captionStyle : null);
      success();
      goPosted(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(
        /sınır|kullanılamaz|limit|can.t be used/i.test(msg)
          ? serverMessage(msg)
          : `${t("memeNew.shareFailed")}${__DEV__ && msg ? ` (${msg})` : ""}`,
      );
      setSaving(false);
    }
  }

  async function share() {
    if (mode === "own") return shareOwn();
    if (mode === "dub") return shareDub();
    if (!isGif) return shareComposed();
    if (!picked || !session) return;
    if (picked.klipy) return shareKlipy(picked.url, picked.aspect, picked.klipy);
    if (!top.trim() && !bottom.trim() && picked.local?.mimeType !== "image/gif") {
      setError(t("memeNew.needTopBottom"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const imageUrl = picked.local
        ? await uploadMemeImage(session.user.id, picked.local.uri, picked.local.mimeType)
        : picked.url;
      const audio = await uploadVoice(session.user.id);
      const id = await createMeme({
        scene: picked.local ? imageUrl : picked.url,
        mediaId: linkedMediaId,
        imageUrl,
        aspect: picked.aspect,
        topText: top,
        bottomText: bottom,
        hasSpoiler: spoiler || forcedSpoiler,
        audio,
      });
      primeMemeAudio(id, audio ? { url: audio.url, rate: audio.rate } : null);
      success();
      goPosted(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(
        /sınır|kullanılamaz|limit|can.t be used/i.test(msg)
          ? serverMessage(msg)
          : `${t("memeNew.shareFailed")}${__DEV__ && msg ? ` (${msg})` : ""}`,
      );
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {/* Klavye açılınca "Paylaş" düğmesi klavyenin üstüne çıksın (yazı yazarken kapanıyordu). */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 44 : 0}
      >
        <Stack.Screen
          options={{ headerTitle: mode === "image" ? t("memeNew.headerMoment") : t("memeNew.headerClip") }}
        />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {title ? <Text style={styles.lead}>{title}</Text> : null}
          {preset ? (
            <View style={styles.soundNote}>
              <Ionicons name="musical-notes" size={16} color={colors.accent} />
              <Text style={styles.soundNoteText}>{t("memeNew.soundNote", { label: preset.label })}</Text>
            </View>
          ) : null}
          {modes.length > 1 ? (
            <View style={styles.modes}>
              {modes.map((m) => (
                <Pressable key={m} onPress={() => setMode(m)} style={[styles.modeTab, mode === m && styles.modeOn]}>
                  <Ionicons name={MODE_ICON[m]} size={15} color={mode === m ? colors.bg : colors.text} />
                  <Text style={[styles.modeText, mode === m && styles.modeTextOn]} numberOfLines={1}>
                    {t(MODE_LABEL[m])}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {mode === "own" ? (
            <LazyOwnVideoEditor value={own} onChange={setOwn} preset={preset} />
          ) : mode === "dub" ? (
            <DubEditor
              videos={videos}
              value={dub}
              onChange={(d) => {
                setDub(d);
                // Spoiler olabilecek sahne seçildi: paylaşımda spoiler işareti açık (kapatılabilir).
                if (d && videos.find((v) => v.key === d.youtubeId)?.spoiler) setSpoiler(true);
              }}
              preset={preset}
              originalSound={clipSound}
            />
          ) : picked && !isGif && cropEditing && !picked.blank ? (
            <CropBox imageUrl={picked.url} aspect={picked.aspect} value={region} onChange={setRegion} />
          ) : picked && !isGif ? (
            <MemeCanvas
              imageUrl={picked.blank ? null : picked.url}
              background={picked.blank}
              filter={filter}
              frame={frame}
              region={region}
              imageAspect={picked.aspect}
              hidden={hiddenIds}
              aspect={canvasAspect}
              layers={layers}
              selected={selected}
              onSelect={setSelected}
              onChange={(l) => setLayers((prev) => prev.map((x) => (x.id === l.id ? l : x)))}
              canvasRef={canvasRef}
            />
          ) : picked?.klipy ? (
            <View style={styles.klipyPreview}>
              {caption.trim() ? <CaptionBand text={caption} style={captionStyle} width={340} /> : null}
              <MemeView
                meme={{ imageUrl: picked.url, aspect: picked.aspect, topText: "", bottomText: "" }}
                radius={0}
              />
            </View>
          ) : picked ? (
            <MemeView meme={{ imageUrl: picked.url, aspect: picked.aspect, topText: top, bottomText: bottom }} />
          ) : (
            <View style={styles.placeholder}>
              {images === null && mediaId ? (
                <ActivityIndicator color={colors.accent} />
              ) : (
                <Text style={styles.muted}>{t("memeNew.pickFromGallery")}</Text>
              )}
            </View>
          )}

          {mode === "image" && picked && !isGif && !picked.blank ? (
            <View style={styles.cropBar}>
              {cropEditing ? (
                <>
                  <Text style={[styles.muted, styles.flex]}>{t("memeFx.cropHint")}</Text>
                  <Pressable
                    onPress={() => {
                      setRegion(null);
                      setCropEditing(false);
                    }}
                    style={styles.chip}
                  >
                    <Text style={styles.chipText}>{t("memeFx.cropReset")}</Text>
                  </Pressable>
                  <Pressable onPress={() => setCropEditing(false)} style={[styles.chip, styles.chipOn]}>
                    <Text style={[styles.chipText, { color: colors.bg }]}>{t("memeFx.cropDone")}</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() => {
                    setSelected(null);
                    setCrop(null);
                    setCropEditing(true);
                  }}
                  style={styles.chip}
                >
                  <Text style={[styles.chipText, region && { color: colors.accent }]}>
                    <Ionicons name="crop-outline" size={13} /> {t("memeFx.cropAdjust")}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}

          {mode === "image" && picked && !isGif && !cropEditing ? (
            <View style={styles.aiBox}>
              <View style={styles.aiHead}>
                <Ionicons name="sparkles" size={16} color={colors.accent} />
                <Text style={[styles.rowTitle, styles.flex]}>{t("memeFx.ai")}</Text>
                {aiHistory.length ? (
                  <Pressable onPress={undoAi} hitSlop={6}>
                    <Text style={[styles.chipText, { color: colors.accent }]}>
                      <Ionicons name="arrow-undo" size={13} /> {t("memeFx.aiUndo")}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <TextField
                value={aiText}
                onChangeText={setAiText}
                placeholder={t("memeFx.aiPlaceholder")}
                maxLength={500}
                multiline
                editable={!aiBusy}
                returnKeyType="send"
                submitBehavior="blurAndSubmit"
                onSubmitEditing={runAi}
              />
              {aiReply ? (
                <Text style={styles.aiReply}>{aiReply}</Text>
              ) : (
                <Text style={styles.muted}>{t("memeFx.aiHint")}</Text>
              )}
              <Button title={t("memeFx.aiSend")} onPress={runAi} loading={aiBusy} />
              <Text style={styles.mutedSmall}>{t("memeFx.aiPrivacy")}</Text>
            </View>
          ) : null}

          {mode === "dub" && dub ? (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{t("memeNew.clipSound")}</Text>
                <Text style={styles.muted}>{t("memeNew.clipSoundHint")}</Text>
              </View>
              <Switch value={clipSound} onValueChange={setClipSound} trackColor={{ true: colors.accent }} />
            </View>
          ) : null}
          {captionOn ? (
            <TextField
              placeholder={klipyPick ? t("klipy.caption") : t("memeNew.clipCaption")}
              value={caption}
              onChangeText={setCaption}
              maxLength={120}
              multiline
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
            />
          ) : null}
          {captionOn && caption.trim() ? (
            <View style={styles.panel}>
              {!klipyPick ? (
                <View style={styles.bandPreview}>
                  <CaptionBand text={caption} style={captionStyle} width={340} />
                </View>
              ) : null}
              <View style={styles.colors}>
                {CAPTION_BGS.map((c) => (
                  <Pressable
                    key={c}
                    accessibilityLabel={c}
                    onPress={() => setCaptionStyle((s) => ({ ...s, bg: c }))}
                    style={[styles.swatch, { backgroundColor: c }, captionStyle.bg === c && styles.swatchOn]}
                  />
                ))}
              </View>
              <View style={styles.colors}>
                {CAPTION_FONTS.map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => setCaptionStyle((s) => ({ ...s, font: f }))}
                    style={[styles.chip, captionStyle.font === f && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, captionFontStyle(f, 13, "#ffffff", memeFonts)]}>
                      {captionText(f, t(`memeNew.captionFonts.${f}`))}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.colors}>
                {CAPTION_ALIGNS.map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => setCaptionStyle((s) => ({ ...s, align: a }))}
                    style={[styles.chip, captionStyle.align === a && styles.chipOn]}
                  >
                    <Text style={styles.chipText}>{t(`memeNew.captionAligns.${a}`)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {mode !== "image" ? (
            <>
              <View style={styles.proHead}>
                <Text style={styles.section}>{t("editor.advanced")}</Text>
                {!pro ? <ProLock /> : null}
              </View>
              {pro ? (
                <>
                  {mode === "own" ? (
                    <TimedOverlayEditor
                      value={overlays}
                      onChange={setOverlays}
                      duration={(own?.durationMs ?? 20_000) / 1000}
                    />
                  ) : null}
                  {mode === "own" || dub ? <Text style={styles.rowTitle}>{t("timedOverlay.cover")}</Text> : null}
                  {mode === "dub" && dub ? (
                    <View style={styles.colors}>
                      {YT_COVERS.map((c, i) => (
                        <Pressable key={c} onPress={() => setCover(i)}>
                          <Image
                            source={`https://i.ytimg.com/vi/${dub.youtubeId}/${c}.jpg`}
                            style={[styles.coverThumb, cover === i && styles.thumbOn]}
                            contentFit="cover"
                          />
                        </Pressable>
                      ))}
                    </View>
                  ) : mode === "own" ? (
                    <View style={styles.colors}>
                      {OWN_COVERS.map((f, i) => (
                        <Pressable key={f} onPress={() => setCover(i)} style={styles.chip}>
                          <Text style={[styles.chipText, cover === i && { color: colors.accent }]}>
                            {t(
                              i === 0
                                ? "timedOverlay.coverStart"
                                : i === 1
                                  ? "timedOverlay.coverMiddle"
                                  : "timedOverlay.coverEnd",
                            )}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </>
              ) : (
                <Text style={styles.muted}>{t("editor.locked")}</Text>
              )}
            </>
          ) : null}

          {mode === "image" && !isGif ? (
            <>
              <View style={styles.proHead}>
                <Text style={styles.section}>{t("editor.templates")}</Text>
                {!pro ? <ProLock /> : null}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickers}>
                {TEMPLATES.map((tpl) => (
                  <Pressable
                    key={tpl.key}
                    onPress={() => applyTemplate(tpl)}
                    style={[styles.tplChip, tpl.key !== "classic" && !pro && styles.dim]}
                  >
                    <Ionicons name={tpl.icon as keyof typeof Ionicons.glyphMap} size={16} color={colors.accent} />
                    <Text style={styles.chipText}>{t(tpl.label)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}

          {mode !== "image" || klipyPick ? null : isGif || !picked ? (
            <View style={styles.fields}>
              <TextField placeholder={t("memeNew.topText")} value={top} onChangeText={setTop} maxLength={120} />
              <TextField
                placeholder={t("memeNew.bottomText")}
                value={bottom}
                onChangeText={setBottom}
                maxLength={120}
              />
            </View>
          ) : (
            <>
              <View style={styles.tools}>
                <Tool
                  icon="text"
                  label={t("memeNew.toolText")}
                  onPress={() => addLayer({ kind: "text", text: t("memeNew.text"), size: 0.09 })}
                />
                <Tool icon="reorder-two-outline" label={t("memeNew.toolClassic")} onPress={addClassic} />
                <Tool icon="person-circle-outline" label={t("memeNew.toolPhoto")} onPress={addPhoto} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickers}>
                {STICKERS.map((e) => (
                  <Pressable key={e} onPress={() => addLayer({ kind: "sticker", text: e, size: 0.16 })} hitSlop={4}>
                    <Text style={styles.sticker}>{e}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickers}>
                {BADGES.map((b) => (
                  <Pressable
                    key={b.label}
                    onPress={() => addBadge(t(b.label), b.color)}
                    style={[styles.badge, { backgroundColor: b.color }, !pro && styles.dim]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: b.color === "#ffffff" || b.color === "#facc15" ? "#000" : "#fff" },
                      ]}
                    >
                      {t(b.label)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.rowTitle}>{t("memeFx.bubbles")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickers}>
                {BUBBLES.map((b) => (
                  <Pressable
                    key={b.key}
                    onPress={() =>
                      addLayer({
                        kind: "bubble",
                        bubble: b.key,
                        shape: b.shape,
                        text: t(b.label),
                        size: 0.075,
                        y: 0.25,
                        anim: "pulse",
                      })
                    }
                    style={[styles.bubbleChip, { backgroundColor: b.color }]}
                  >
                    <Text style={styles.bubbleChipText}>{t(b.label)}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              {current ? (
                <View style={styles.panel}>
                  {current.kind === "bubble" ? (
                    <>
                      <TextField
                        value={current.text ?? ""}
                        onChangeText={(v) => update({ text: v })}
                        placeholder={t("memeNew.text")}
                        maxLength={60}
                      />
                      <Text style={styles.rowTitle}>{t("memeFx.shape")}</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.colors}
                      >
                        {BUBBLE_SHAPES.map((sh) => (
                          <Pressable key={sh.key} onPress={() => update({ shape: sh.key })} style={styles.chip}>
                            <Text
                              style={[
                                styles.chipText,
                                (current.shape ?? "speech") === sh.key && { color: colors.accent },
                              ]}
                            >
                              <Ionicons name={sh.icon as keyof typeof Ionicons.glyphMap} size={13} />{" "}
                              {t(`memeFx.shapes.${sh.key}`)}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                      <View style={styles.colors}>
                        {BUBBLE_COLORS.map((c) => (
                          <Pressable
                            key={c}
                            onPress={() => update({ color: c })}
                            style={[
                              styles.swatch,
                              { backgroundColor: c },
                              (current.color ?? BUBBLES.find((b) => b.key === current.bubble)?.color) === c &&
                                styles.swatchOn,
                            ]}
                          />
                        ))}
                      </View>
                    </>
                  ) : null}
                  {current.kind !== "image" ? (
                    <>
                      <Text style={styles.rowTitle}>{t("memeFx.anim")}</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.colors}
                      >
                        <Pressable onPress={() => update({ anim: undefined })} style={styles.chip}>
                          <Text style={[styles.chipText, !current.anim && { color: colors.accent }]}>
                            {t("memeFx.animNone")}
                          </Text>
                        </Pressable>
                        {ANIMS.map((a) => (
                          <Pressable key={a.key} onPress={() => update({ anim: a.key })} style={styles.chip}>
                            <Text style={[styles.chipText, current.anim === a.key && { color: colors.accent }]}>
                              {t(`memeFx.anims.${a.key}`)}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                      {current.anim ? <Text style={styles.mutedSmall}>{t("memeFx.animNote")}</Text> : null}
                    </>
                  ) : null}
                  {current.kind === "text" ? (
                    <>
                      <TextField
                        value={current.text ?? ""}
                        onChangeText={(v) => update({ text: v })}
                        placeholder={t("memeNew.text")}
                        maxLength={140}
                        multiline
                      />
                      <View style={styles.colors}>
                        {TEXT_COLORS.map((c) => (
                          <Pressable
                            key={c}
                            onPress={() => update({ color: c })}
                            style={[
                              styles.swatch,
                              { backgroundColor: c },
                              (current.color ?? "#ffffff") === c && styles.swatchOn,
                            ]}
                          />
                        ))}
                        <Pressable onPress={() => update({ boxed: !current.boxed })} style={styles.chip}>
                          <Text style={[styles.chipText, current.boxed && { color: colors.accent }]}>
                            {t("memeNew.box")}
                          </Text>
                        </Pressable>
                      </View>
                      {pro ? (
                        <>
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.colors}
                          >
                            {FONT_KEYS.map((f) => (
                              <Pressable key={f} onPress={() => update({ font: f })} style={styles.chip}>
                                <Text
                                  style={[
                                    styles.chipText,
                                    (current.font ?? "default") === f && { color: colors.accent },
                                  ]}
                                >
                                  {t(`editor.fonts.${f}`)}
                                </Text>
                              </Pressable>
                            ))}
                          </ScrollView>
                          <View style={styles.colors}>
                            {(["left", "center", "right"] as const).map((a) => (
                              <Pressable key={a} onPress={() => update({ align: a })} style={styles.chip} hitSlop={4}>
                                <Text
                                  style={[
                                    styles.chipText,
                                    (current.align ?? "center") === a && { color: colors.accent },
                                  ]}
                                >
                                  {a === "left" ? "⇤" : a === "right" ? "⇥" : "↔"}
                                </Text>
                              </Pressable>
                            ))}
                            {[1, 0.75, 0.5].map((o) => (
                              <Pressable key={o} onPress={() => update({ opacity: o })} style={styles.chip}>
                                <Text
                                  style={[styles.chipText, (current.opacity ?? 1) === o && { color: colors.accent }]}
                                >
                                  %{Math.round(o * 100)}
                                </Text>
                              </Pressable>
                            ))}
                            <Pressable
                              onPress={() => update({ outline: current.outline === false })}
                              style={styles.chip}
                            >
                              <Text style={[styles.chipText, current.outline !== false && { color: colors.accent }]}>
                                {t("editor.outline")}
                              </Text>
                            </Pressable>
                          </View>
                        </>
                      ) : null}
                    </>
                  ) : null}
                  {current.kind === "image" ? (
                    <Pressable onPress={() => update({ round: !current.round })} style={styles.chip}>
                      <Text style={[styles.chipText, current.round && { color: colors.accent }]}>
                        {t("memeNew.roundCrop")}
                      </Text>
                    </Pressable>
                  ) : null}
                  <View style={styles.tools}>
                    <Tool
                      icon="remove"
                      label={t("memeNew.smaller")}
                      onPress={() => update({ size: Math.max(0.03, current.size * 0.85) })}
                    />
                    <Tool
                      icon="add"
                      label={t("memeNew.bigger")}
                      onPress={() => update({ size: Math.min(1.5, current.size * 1.15) })}
                    />
                    <Tool
                      icon="refresh"
                      label={t("memeNew.rotate")}
                      onPress={() => update({ rotation: current.rotation + 15 })}
                    />
                    <Tool icon="layers-outline" label={t("memeNew.bringFront")} onPress={bringFront} />
                    <Tool icon="trash-outline" label={t("common.delete")} onPress={removeCurrent} danger />
                  </View>
                </View>
              ) : (
                <Text style={styles.muted}>{t("memeNew.hint")}</Text>
              )}

              <View style={styles.proHead}>
                <Text style={styles.section}>{t("editor.advanced")}</Text>
                {!pro ? <ProLock /> : null}
              </View>
              {pro ? (
                <View style={styles.panel}>
                  {!picked.blank ? (
                    <>
                      <Text style={styles.rowTitle}>{t("editor.filter")}</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.colors}
                      >
                        {FILTERS.map((f) => (
                          <Pressable key={f.key} onPress={() => setFilter(f.key)} style={styles.chip}>
                            <Text style={[styles.chipText, filter === f.key && { color: colors.accent }]}>
                              {t(`editor.filters.${f.key}`)}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                      <Text style={styles.rowTitle}>{t("editor.crop")}</Text>
                      <View style={styles.colors}>
                        {CROPS.map((c) => (
                          <Pressable
                            key={c.key}
                            onPress={() => {
                              setCrop(c.ratio);
                              setRegion(null);
                            }}
                            style={styles.chip}
                          >
                            <Text style={[styles.chipText, crop === c.ratio && { color: colors.accent }]}>
                              {c.ratio === null ? "↺" : c.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  ) : null}
                  <Text style={styles.rowTitle}>{t("editor.frame")}</Text>
                  <View style={styles.colors}>
                    {FRAMES.map((f) => (
                      <Pressable
                        key={String(f)}
                        onPress={() => setFrame(f)}
                        style={[
                          styles.swatch,
                          { backgroundColor: f ?? "transparent", borderColor: colors.border },
                          frame === f && styles.swatchOn,
                        ]}
                      >
                        {f === null ? <Ionicons name="close" size={16} color={colors.textMuted} /> : null}
                      </Pressable>
                    ))}
                  </View>
                  {Platform.OS === "ios" ? (
                    <>
                      <Button variant="ghost" title={t("editor.shareStory")} onPress={shareStory} />
                      <Text style={styles.muted}>{t("editor.shareStoryHint")}</Text>
                    </>
                  ) : null}
                </View>
              ) : null}
            </>
          )}

          {picked && mode === "image" ? <VoiceRecorder value={voice} onChange={setVoice} /> : null}

          {mode === "image" ? <Text style={styles.section}>{t("memeNew.image")}</Text> : null}
          {mode === "image" ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
              <Pressable onPress={pickFromGallery} style={[styles.thumb, styles.gallery]}>
                <Ionicons name="images-outline" size={22} color={colors.accent} />
                <Text style={styles.galleryText}>{t("memeNew.galleryGif")}</Text>
              </Pressable>
              {(images ?? []).map((img) => (
                <Pressable
                  key={img.url}
                  onPress={() => {
                    setPicked(img);
                    // Spoiler olabilecek sahnenin karesi: paylaşımda spoiler işareti açık (kapatılabilir).
                    if (img.spoiler) setSpoiler(true);
                  }}
                >
                  <Image
                    source={img.url}
                    style={[styles.thumb, picked?.url === img.url && styles.thumbOn]}
                    contentFit="cover"
                  />
                  {img.spoiler ? (
                    <View style={styles.thumbBadge}>
                      <Ionicons name="eye-off" size={12} color="#fff" />
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {!mediaId ? <MediaLinkPicker value={linked} onChange={setLinked} /> : null}

          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{t("memeNew.spoiler")}</Text>
              <Text style={styles.muted}>{t("memeNew.spoilerHint")}</Text>
            </View>
            <Switch
              value={spoiler || forcedSpoiler}
              onValueChange={setSpoiler}
              disabled={forcedSpoiler}
              trackColor={{ true: colors.accent }}
            />
          </View>
          {spoilerReason ? (
            <Text style={styles.muted}>
              {spoilerReason === "scene" ? t("memeNew.spoilerForcedScene") : t("memeNew.spoilerForcedSound")}
            </Text>
          ) : null}
          <Text style={styles.rules}>{t("memeNew.rules")}</Text>
        </ScrollView>
        <View style={styles.footer}>
          <ErrorText>{error}</ErrorText>
          <Button title={t("common.share")} onPress={share} loading={saving} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Gelişmiş editör kilidi: Üretici üyeliğine yönlendirir. */
function ProLock() {
  return (
    <Pressable onPress={() => router.push("/membership")} style={styles.lock} hitSlop={6}>
      <Ionicons name="lock-closed" size={12} color={colors.accent} />
      <Text style={styles.lockText}>{t("editor.pro")}</Text>
    </Pressable>
  );
}

function Tool({
  icon,
  label,
  onPress,
  danger = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tool, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.text} />
      <Text style={[styles.toolText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

const THUMB = 96;

const styles = StyleSheet.create({
  thumbBadge: {
    position: "absolute",
    top: 4,
    right: 4,
    padding: 3,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  soundNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  soundNoteText: { color: colors.textMuted, fontSize: 12, flex: 1, lineHeight: 17 },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 30, gap: 14 },
  lead: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  placeholder: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  muted: { color: colors.textMuted, fontSize: 13 },
  fields: { gap: 10 },
  modes: { flexDirection: "row", gap: 8 },
  modeTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  modeOn: { backgroundColor: colors.text },
  modeText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  modeTextOn: { color: colors.bg },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tool: {
    flexGrow: 1,
    alignItems: "center",
    gap: 3,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  toolText: { color: colors.text, fontSize: 11, fontWeight: "700" },
  stickers: { gap: 10, paddingVertical: 2 },
  sticker: { fontSize: 30 },
  panel: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  colors: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  proHead: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  lock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  lockText: { color: colors.accent, fontSize: 11, fontWeight: "800" },
  tplChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: "900" },
  dim: { opacity: 0.45 },
  coverThumb: { width: 72, height: 40, borderRadius: 6, backgroundColor: colors.surface },
  swatchOn: { borderWidth: 3, borderColor: colors.accent },
  chip: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  chipOn: { backgroundColor: colors.accent },
  bandPreview: { borderRadius: 8, overflow: "hidden" },
  klipyPreview: { borderRadius: 12, overflow: "hidden" },
  mutedSmall: { color: colors.textMuted, fontSize: 11 },
  cropBar: { flexDirection: "row", alignItems: "center", gap: 8 },
  aiBox: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  aiHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  aiReply: { color: colors.text, fontSize: 13, fontStyle: "italic" },
  bubbleChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 2, borderColor: "#000" },
  bubbleChipText: { color: "#000", fontSize: 12, fontWeight: "900" },
  section: { color: colors.text, fontSize: 16, fontWeight: "800" },
  thumbs: { gap: 8 },
  thumb: { width: THUMB, height: THUMB * 0.62, borderRadius: 8, backgroundColor: colors.surface },
  thumbOn: { borderWidth: 3, borderColor: colors.accent },
  gallery: { alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderColor: colors.border },
  galleryText: { color: colors.accent, fontSize: 11, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  rules: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
