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
  ScrollView,
  Share,
  Switch,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadError } from "@/components/load-error";
import { useLeaveGuard } from "@/components/leave-guard";
import { Button, ErrorText, TextField } from "@/components/form";
import { HowToLink } from "@/components/how-to-link";
import { CropBox } from "@/components/crop-box";
import { MemeCanvas, type MemeLayer } from "@/components/meme-canvas";
import { TextEditSheet } from "@/components/meme-editor/text-edit-sheet";
import { Pressable } from "@/components/pressable";
import { TimedOverlayEditor } from "@/components/timed-overlay-editor";
import type { TimedOverlay } from "@/components/timed-overlays";
import { BADGES, TEMPLATES, type EditorTemplate, type FilterKey } from "@/lib/editor-presets";
import { getMembershipStatus, isActive } from "@/lib/purchases";
import { DubEditor, type Dub } from "@/components/dub-editor";
import { MediaLinkPicker } from "@/components/media-link-picker";
import { LazyOwnVideoEditor } from "@/components/own-video-lazy";
import type { OwnDub } from "@/components/own-video-dub";
import { CaptionBand, MemeView } from "@/components/meme-view";
import { VoiceRecorder, type VoiceTake } from "@/components/voice-recorder";
import { colors } from "@/constants/colors";
import { createMeme, getMediaImages, uploadMemeImage, type MemeImageChoice, type MemeVideoChoice } from "@/lib/memes";
import { useMemeFonts } from "@/lib/meme-fonts";
import { layersToOverlays, MAX_OVERLAYS } from "@/lib/gif-remix";
import { isKlipyUrl, klipyCustomerId, klipyShared } from "@/lib/klipy";
import { primeMemeAudio, primeMemeCaption, primeMemeFx, uploadMemeAudio } from "@/lib/meme-audio";
import { applyMemeAiOps, askMemeAi } from "@/lib/meme-ai";
import { cutoutAvailable, type Cutout } from "@/lib/cutout";
import { BUBBLES, DEFAULT_CAPTION, type CaptionStyle, type CropRegion } from "@/lib/meme-fx";
import { captureView, captureViewBase64, snapshotAvailable, type ViewHandle } from "@/lib/snapshot";
import { uploadMemeVideo, videoAvailable, videoStills } from "@/lib/video";
import { useRevealInput } from "@/lib/use-reveal-input";
import { useAuth } from "@/providers/auth-provider";
import { success } from "@/lib/haptics";
import { t, serverMessage } from "@/lib/i18n";
import { AdvancedPanel } from "@/components/meme-editor/advanced-panel";
import { AiBox } from "@/components/meme-editor/ai-box";
import { CutoutBox, useCutouts } from "@/components/meme-editor/cutout-box";
import { CaptionPanel } from "@/components/meme-editor/caption-panel";
import {
  MODE_ICON,
  MODE_LABEL,
  OWN_COVERS,
  STICKERS,
  YT_COVERS,
  type Mode,
  type Picked,
} from "@/components/meme-editor/constants";
import { LayerPanel } from "@/components/meme-editor/layer-panel";
import { styles } from "@/components/meme-editor/styles";
import { ProLock, Tool } from "@/components/meme-editor/tool";

let layerSeq = 0;
const newId = () => `l${++layerSeq}`;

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
  const [imagesFailed, setImagesFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setImagesFailed(false);
    setAttempt((n) => n + 1);
  };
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
  // Katman sürüklenirken sayfa kaymasın (iOS'ta sayfanın kaydırması katmanın dokunmasına rağmen devreye giriyordu).
  const [layerGesture, setLayerGesture] = useState(false);
  // Yerinde düzenlenen yazı / balon katmanı (tuvalde dokununca ya da yeni yazı eklenince).
  const [editing, setEditing] = useState<string | null>(null);
  const editingLayer = layers.find((l) => l.id === editing) ?? null;
  const canvasRef = useRef<ViewHandle>(null);
  const [spoiler, setSpoiler] = useState(false);
  const [voice, setVoice] = useState<VoiceTake | null>(() => preset?.take ?? null);
  // Sahne dublajı: içeriğin videosundan bir kesit + seslendirme.
  const [videos, setVideos] = useState<MemeVideoChoice[]>([]);
  // Üretici üyelik: gelişmiş editör ve hareketli üretim (fragman dublajı, kendi videon, animasyonlu katman).
  const [pro, setPro] = useState(false);
  const [pickedMode, setMode] = useState<Mode>(modeParam === "dub" || modeParam === "own" ? modeParam : "image");
  // Hareketli üretim yalnızca Üretici'de: bağlantıyla kesit modunda açılsa da üretici değilse Anlık'ta kalır.
  const mode: Mode = pro ? pickedMode : "image";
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
  // Kesit sekmeleri herkese görünür (kilitli): üretici olmayan basınca neden açılmadığı söylenir.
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
      .catch(() => !cancelled && setImagesFailed(true));
    return () => {
      cancelled = true;
    };
  }, [mediaId, image, videoParam, modeParam, attempt]);

  // Yalnızca emek verilen şeyler sorulur; sahne seçip geri çıkmak serbest.
  const { guard, leave } = useLeaveGuard(
    layers.length > 0 ||
      !!(top || bottom || caption).trim() ||
      overlays.length > 0 ||
      !!own ||
      !!dub?.take ||
      (!!voice && voice.uri !== preset?.take.uri),
  );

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
    return layer.id;
  }
  function update(patch: Partial<MemeLayer>) {
    if (!current) return;
    setLayers((prev) => prev.map((l) => (l.id === current.id ? { ...l, ...patch } : l)));
  }
  function removeCurrent() {
    if (selected) removeLayer(selected);
  }
  /** Katmanı sil (tuvaldeki "×" ya da paneldeki Sil). */
  function removeLayer(id: string) {
    setLayers((prev) => prev.filter((l) => l.id !== id));
    setSelected((cur) => (cur === id ? null : cur));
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

  const cutouts = useCutouts(session?.user.id, setError);
  function addCutout(c: Cutout) {
    addLayer({
      kind: "image",
      uri: c.outlined,
      cutout: { plain: c.plain, outlined: c.outlined },
      aspect: c.aspect,
      size: 0.45,
    });
  }
  /** Galeriden fotoğraf seç, içindeki kişiyi / nesneyi kesip tuvale koy. */
  async function pickCutout() {
    if (!pro) {
      setError(t("editor.locked"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (result.canceled || !result.assets[0]) return;
    const made = await cutouts.cut(result.assets[0].uri);
    if (made) addCutout(made);
  }
  /** Tuvaldeki fotoğraf katmanının arka planını sil (yeri ve açısı aynı kalır). */
  async function cutCurrent() {
    if (!pro) {
      setError(t("editor.locked"));
      return;
    }
    if (!current?.uri) return;
    const { id, uri } = current;
    const made = await cutouts.cut(uri);
    if (!made) return;
    setLayers((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              uri: made.outlined,
              cutout: { plain: made.plain, outlined: made.outlined },
              aspect: made.aspect,
              round: false,
            }
          : l,
      ),
    );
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
    const animated = layers.filter((l) => l.anim && l.kind !== "image").slice(0, MAX_OVERLAYS);
    const fx: TimedOverlay[] = layersToOverlays(animated);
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
      leave(() => goPosted(id));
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
      leave(() => goPosted(id));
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
      leave(() => goPosted(id));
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
    // Katmanlar GIF'e basılmaz: ayrı saklanır, orijinal GIF'in üstünde çizilir (KLIPY: medya kopyalanmaz).
    if (layers.filter((l) => l.kind !== "image").length > MAX_OVERLAYS) {
      setError(t("memeNew.tooManyLayers", { count: MAX_OVERLAYS }));
      setSaving(false);
      return;
    }
    const fx = layersToOverlays(layers);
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
        overlays: fx.length ? fx : null,
      });
      primeMemeFx(id, fx);
      klipyShared("gifs", k.slug, klipyCustomerId(session.user.id), k.q);
      primeMemeAudio(id, audio ? { url: audio.url, rate: audio.rate } : null);
      primeMemeCaption(id, caption.trim() ? captionStyle : null);
      success();
      leave(() => goPosted(id));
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
      leave(() => goPosted(id));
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

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [footer, setFooter] = useState(90);
  // Tuvaldeki yazı kendi penceresinde düzenlenir: o zaman sayfa yerinde kalır.
  const reveal = useRevealInput(scrollRef, footer, !editingLayer);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {/* Klavye açılınca "Paylaş" düğmesi klavyenin üstüne çıksın (yazı yazarken kapanıyordu). Başlık saydam, ekran en
          tepeden başlıyor: ayrıca başlık payı eklenirse araya boşluk giriyor. */}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Stack.Screen
          options={{ headerTitle: mode === "image" ? t("memeNew.headerMoment") : t("memeNew.headerClip") }}
        />
        <ScrollView
          ref={scrollRef}
          {...reveal}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          scrollEnabled={!layerGesture}
        >
          <View style={styles.leadRow}>
            <Text style={[styles.lead, styles.flex]} numberOfLines={2}>
              {title}
            </Text>
            <HowToLink topic="memes" />
          </View>
          {preset ? (
            <View style={styles.soundNote}>
              <Ionicons name="musical-notes" size={16} color={colors.accent} />
              <Text style={styles.soundNoteText}>{t("memeNew.soundNote", { label: preset.label })}</Text>
            </View>
          ) : null}
          {modes.length > 1 ? (
            <View style={styles.modes}>
              {modes.map((m) => (
                <Pressable
                  key={m}
                  testID={`mode-${m}`}
                  onPress={() => {
                    if (m !== "image" && !pro) {
                      setError(t("editor.lockedMotion"));
                      return;
                    }
                    setError(null);
                    setMode(m);
                  }}
                  style={[styles.modeTab, mode === m && styles.modeOn, m !== "image" && !pro && styles.dim]}
                >
                  <Ionicons name={MODE_ICON[m]} size={18} color={mode === m ? colors.bg : colors.text} />
                  <Text style={[styles.modeText, mode === m && styles.modeTextOn]} numberOfLines={1}>
                    {t(MODE_LABEL[m])}
                  </Text>
                  {m !== "image" && !pro ? (
                    <Ionicons name="lock-closed" size={12} color={colors.accent} style={styles.modeLock} />
                  ) : null}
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
              onDelete={removeLayer}
              onGesture={setLayerGesture}
              onEdit={setEditing}
              canvasRef={canvasRef}
            />
          ) : picked?.klipy ? (
            // GIF orijinal adresinden oynar; katmanlar üstünde düzenlenir ve ayrı saklanır.
            <View style={styles.klipyPreview}>
              {caption.trim() ? <CaptionBand text={caption} style={captionStyle} width={340} /> : null}
              <MemeCanvas
                imageUrl={picked.url}
                region={null}
                imageAspect={picked.aspect}
                hidden={[]}
                aspect={picked.aspect}
                layers={layers.filter((l) => l.kind !== "image")}
                selected={selected}
                onSelect={setSelected}
                onChange={(l) => setLayers((prev) => prev.map((x) => (x.id === l.id ? l : x)))}
                onDelete={removeLayer}
                onGesture={setLayerGesture}
                onEdit={setEditing}
                canvasRef={canvasRef}
              />
            </View>
          ) : picked ? (
            <MemeView meme={{ imageUrl: picked.url, aspect: picked.aspect, topText: top, bottomText: bottom }} />
          ) : (
            <View style={styles.placeholder}>
              {images === null && imagesFailed ? (
                <LoadError onRetry={retry} />
              ) : images === null && mediaId ? (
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
            <AiBox
              aiHistory={aiHistory}
              undoAi={undoAi}
              aiText={aiText}
              setAiText={setAiText}
              aiBusy={aiBusy}
              aiReply={aiReply}
              runAi={runAi}
              locked={!pro}
            />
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
            <CaptionPanel
              klipyPick={klipyPick}
              caption={caption}
              captionStyle={captionStyle}
              setCaptionStyle={setCaptionStyle}
              memeFonts={memeFonts}
            />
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
                        <Pressable
                          key={c}
                          onPress={() => setCover(i)}
                          accessibilityLabel={t("common.a11y.coverOption", { n: i + 1 })}
                          accessibilityState={{ selected: cover === i }}
                        >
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
              <ScrollView
                horizontal
                scrollsToTop={false}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.stickers}
              >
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

          {mode !== "image" ? null : (isGif && !klipyPick) || !picked ? (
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
                  onPress={() => {
                    const id = addLayer({ kind: "text", text: t("memeNew.text"), size: 0.09 });
                    setEditing(id);
                  }}
                />
                <Tool icon="reorder-two-outline" label={t("memeNew.toolClassic")} onPress={addClassic} />
                {klipyPick ? null : (
                  <Tool icon="person-circle-outline" label={t("memeNew.toolPhoto")} onPress={addPhoto} />
                )}
              </View>
              {cutoutAvailable && !klipyPick ? (
                <CutoutBox
                  saved={cutouts.saved}
                  busy={cutouts.busy}
                  locked={!pro}
                  onPick={pickCutout}
                  onAdd={addCutout}
                  onRemove={cutouts.remove}
                />
              ) : null}
              <ScrollView
                horizontal
                scrollsToTop={false}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.stickers}
              >
                {STICKERS.map((e) => (
                  <Pressable key={e} onPress={() => addLayer({ kind: "sticker", text: e, size: 0.16 })} hitSlop={4}>
                    <Text style={styles.sticker}>{e}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <ScrollView
                horizontal
                scrollsToTop={false}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.stickers}
              >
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
              <ScrollView
                horizontal
                scrollsToTop={false}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.stickers}
              >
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
                <LayerPanel
                  current={current}
                  pro={pro}
                  update={update}
                  bringFront={bringFront}
                  removeCurrent={removeCurrent}
                  onCut={cutoutAvailable ? cutCurrent : undefined}
                  cutting={cutouts.busy}
                />
              ) : (
                <Text style={styles.muted}>{t("memeNew.hint")}</Text>
              )}

              {klipyPick ? null : (
                <View style={styles.proHead}>
                  <Text style={styles.section}>{t("editor.advanced")}</Text>
                  {!pro ? <ProLock /> : null}
                </View>
              )}
              {klipyPick ? null : pro ? (
                <AdvancedPanel
                  blank={!!picked.blank}
                  filter={filter}
                  setFilter={setFilter}
                  crop={crop}
                  setCrop={setCrop}
                  setRegion={setRegion}
                  frame={frame}
                  setFrame={setFrame}
                  shareStory={shareStory}
                />
              ) : null}
            </>
          )}

          {picked && mode === "image" ? <VoiceRecorder value={voice} onChange={setVoice} /> : null}

          {mode === "image" ? <Text style={styles.section}>{t("memeNew.image")}</Text> : null}
          {mode === "image" ? (
            <ScrollView
              horizontal
              scrollsToTop={false}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbs}
            >
              <Pressable onPress={pickFromGallery} style={[styles.thumb, styles.gallery]}>
                <Ionicons name="images-outline" size={22} color={colors.accent} />
                <Text style={styles.galleryText}>{t("memeNew.galleryGif")}</Text>
              </Pressable>
              {(images ?? []).map((img, i) => (
                <Pressable
                  key={img.url}
                  accessibilityLabel={t("common.a11y.sceneOption", { n: i + 1 })}
                  accessibilityState={{ selected: picked?.url === img.url }}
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
        {editingLayer ? (
          <TextEditSheet
            value={editingLayer.text ?? ""}
            maxLength={editingLayer.kind === "bubble" ? 60 : 140}
            onChange={(v) => setLayers((prev) => prev.map((l) => (l.id === editingLayer.id ? { ...l, text: v } : l)))}
            onClose={(empty) => {
              if (empty) removeLayer(editingLayer.id);
              setEditing(null);
            }}
          />
        ) : null}
        <View style={styles.footer} onLayout={(e) => setFooter(e.nativeEvent.layout.height)}>
          <ErrorText>{error}</ErrorText>
          <Button title={t("common.share")} onPress={share} loading={saving} />
        </View>
      </KeyboardAvoidingView>
      {guard}
    </SafeAreaView>
  );
}
