import { useState, type RefObject } from "react";
import { Share } from "react-native";

import type { Dub } from "@/components/dub-editor";
import type { OwnDub } from "@/components/own-video-dub";
import { layersToOverlays, MAX_OVERLAYS } from "@/lib/gif-remix";
import { success } from "@/lib/haptics";
import { serverMessage, t } from "@/lib/i18n";
import { klipyCustomerId, klipyShared } from "@/lib/klipy";
import { primeMemeAudio, primeMemeCaption, primeMemeFx, uploadMemeAudio } from "@/lib/meme-audio";
import { createMeme, uploadMemeImage } from "@/lib/memes";
import { captureView, type ViewHandle } from "@/lib/snapshot";
import { uploadMemeVideo, videoStills } from "@/lib/video";

import { OWN_COVERS, YT_COVERS, type Mode, type Picked } from "./constants";
import type { Draft } from "./use-draft";
import type { Layers } from "./use-layers";
import type { Look } from "./use-look";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Sunucunun kullanıcıya gösterilecek iletileri (sınır, kullanılamaz…); gerisi genel hatayla söylenir. */
const TELL = /sınır|kullanılamaz|limit|can.t be used/i;
const TELL_OWN = /sınır|kullanılamaz|seslendirme|limit|can.t be used|dub/i;

/** Paylaşma: seçilen malzemeye göre yükler, memeyi oluşturur; `saving` sürerken, `hidden` resme basılmayan katmanlar. */
export function useShare({
  userId,
  mode,
  picked,
  dub,
  draft,
  canvas,
  look,
  canvasRef,
  mediaId,
  hasSpoiler,
  pro,
  onError,
  onDone,
}: {
  userId: string | undefined;
  mode: Mode;
  picked: Picked | null;
  dub: Dub | null;
  draft: Draft;
  canvas: Layers;
  look: Look;
  canvasRef: RefObject<ViewHandle | null>;
  mediaId: string | null;
  hasSpoiler: boolean;
  pro: boolean;
  onError: (message: string | null) => void;
  onDone: (id: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const { caption, captionStyle, clipSound, cover, voice } = draft;
  const common = { mediaId, hasSpoiler };

  /** Paylaşım işini yürütür; hata olursa söyler ve yeniden denenebilir bırakır. `null`: iş kendi hatasını gösterdi. */
  async function post(job: () => Promise<string | null>, tell = TELL) {
    setSaving(true);
    onError(null);
    try {
      const id = await job();
      if (id === null) return setSaving(false);
      success();
      onDone(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      onError(tell.test(msg) ? serverMessage(msg) : `${t("memeNew.shareFailed")}${__DEV__ && msg ? ` (${msg})` : ""}`);
      setSaving(false);
    }
  }

  /** Seslendirme varsa yükle; paylaşılan memeye bağlanacak bilgiyi döner. */
  async function uploadVoice(uid: string) {
    if (!voice) return null;
    return { url: await uploadMemeAudio(uid, voice.uri), rate: voice.rate, ms: voice.ms };
  }

  async function shareComposed(uid: string) {
    if (look.cropEditing) {
      // Kırpma kutusu açıkken tuval çizili değil: kapat, bir kare bekle.
      look.setCropEditing(false);
      await pause(150);
    }
    const { layers } = canvas;
    if (!picked || !canvasRef.current) return;
    if (layers.length === 0 && !voice) return onError(t("memeNew.needContent"));
    canvas.setSelected(null);
    // Animasyonlu katmanlar resme basılmaz; memenin üstünde oynamak üzere ayrıca kaydedilir (en fazla 12).
    const animated = layers.filter((l) => l.anim && l.kind !== "image").slice(0, MAX_OVERLAYS);
    const fx = layersToOverlays(animated);
    setHidden(animated.map((l) => l.id));
    await post(async () => {
      // Seçim çerçevesi kalksın diye bir kare bekle, sonra tuvalin resmini çek.
      await pause(80);
      let uri: string;
      try {
        uri = await captureView(canvasRef.current!);
      } catch {
        onError(t("memeNew.needNewVersion"));
        return null;
      } finally {
        setHidden([]);
      }
      const imageUrl = await uploadMemeImage(uid, uri, "image/jpeg");
      const audio = await uploadVoice(uid);
      const id = await createMeme({
        ...common,
        // Kaynak sahne: içeriğin karesi (galeriden seçildiyse yerel dosya; o zaman gruplanmaz).
        scene: picked.local || picked.blank ? null : picked.url,
        imageUrl,
        aspect: look.aspect,
        topText: "",
        bottomText: "",
        audio,
        overlays: fx,
      });
      primeMemeAudio(id, audio ? { url: audio.url, rate: audio.rate } : null);
      primeMemeFx(id, fx);
      return id;
    });
  }

  async function shareDub(uid: string, d: Dub) {
    if (d.end <= d.start) return onError(t("memeNew.pickClipFirst"));
    await post(async () => {
      // Seslendirme isteğe bağlı: yoksa kesit YouTube'un kendi sesiyle oynar.
      const url = d.take ? await uploadMemeAudio(uid, d.take.uri) : null;
      const audio = d.take && url ? { url, rate: d.take.rate, ms: d.take.ms } : null;
      const clip = { youtubeId: d.youtubeId, start: d.start, end: d.end };
      const id = await createMeme({
        ...common,
        scene: `yt:${d.youtubeId}:${Math.round(d.start)}`,
        // Kapak: videonun küçük resmi (16:9 kutuda kırpılınca siyah şeritler kalkar).
        imageUrl: `https://i.ytimg.com/vi/${d.youtubeId}/${YT_COVERS[cover] ?? "hqdefault"}.jpg`,
        aspect: 16 / 9,
        topText: caption,
        bottomText: "",
        audio,
        clip,
        clipSound,
        captionStyle: caption.trim() ? captionStyle : null,
      });
      primeMemeAudio(id, { url, rate: audio?.rate ?? 1, clip, clipSound, captionStyle });
      return id;
    });
  }

  async function shareOwn(uid: string, own: OwnDub) {
    const { take } = own;
    if (!take) return onError(t("memeNew.dubVideoFirst"));
    await post(async () => {
      // Kapak ve yapay zekâ denetimi için videodan kareler; video, kareler ve ses yüklenir.
      const stills = await videoStills(own.uri, own.durationMs);
      const [videoUrl, audioUrl, ...frames] = await Promise.all([
        uploadMemeVideo(uid, own.uri),
        uploadMemeAudio(uid, take.uri),
        ...stills.frames.map((f) => uploadMemeImage(uid, f, "image/jpeg")),
      ]);
      const id = await createMeme({
        ...common,
        imageUrl: frames[Math.round((OWN_COVERS[cover] ?? 0) * (frames.length - 1))] ?? frames[0],
        aspect: own.width / own.height,
        topText: "",
        bottomText: "",
        audio: { url: audioUrl, rate: take.rate, ms: take.ms },
        video: { url: videoUrl, frames },
        overlays: pro ? draft.overlays : null,
        // Aynı videodan yapılan memeler tek sahne (dosya her seçişte yeniden kodlandığı için adresler farklı).
        scene: `own:${uid}:${own.source}`,
      });
      primeMemeAudio(id, { url: audioUrl, rate: take.rate, video: videoUrl });
      return id;
    }, TELL_OWN);
  }

  /** KLIPY izni düz GIF için: üstüne yazı / çıkartma ve ses eklenmez (docs/third-party-terms.md → KLIPY). */
  async function shareKlipy(uid: string, p: Picked, k: { slug: string; q: string }) {
    await post(async () => {
      const style = caption.trim() ? captionStyle : null;
      const id = await createMeme({
        ...common,
        scene: `klipy:${k.slug}`,
        imageUrl: p.url,
        aspect: p.aspect,
        topText: caption,
        bottomText: "",
        captionStyle: style,
      });
      primeMemeFx(id, []);
      klipyShared("gifs", k.slug, klipyCustomerId(uid), k.q);
      primeMemeAudio(id, null);
      primeMemeCaption(id, style);
      return id;
    });
  }

  /** Galeriden GIF: hareket bozulmasın diye resme basılmaz, klasik üst / alt yazıyla paylaşılır. */
  async function shareGif(uid: string, p: Picked) {
    await post(async () => {
      const imageUrl = p.local ? await uploadMemeImage(uid, p.local.uri, p.local.mimeType) : p.url;
      const audio = await uploadVoice(uid);
      const id = await createMeme({
        ...common,
        scene: imageUrl,
        imageUrl,
        aspect: p.aspect,
        topText: draft.top,
        bottomText: draft.bottom,
        audio,
      });
      primeMemeAudio(id, audio ? { url: audio.url, rate: audio.rate } : null);
      return id;
    });
  }

  async function share() {
    if (!userId) return;
    if (mode === "own") return draft.own ? shareOwn(userId, draft.own) : undefined;
    if (mode === "dub") return dub ? shareDub(userId, dub) : undefined;
    if (picked?.klipy) return shareKlipy(userId, picked, picked.klipy);
    if (picked?.local?.mimeType === "image/gif") return shareGif(userId, picked);
    return shareComposed(userId);
  }

  /** Hikâye: 9:16 görsel olarak paylaş (iOS paylaşım sayfası; Instagram / WhatsApp hikâyesine gönderilebilir). */
  async function shareStory() {
    if (!canvasRef.current) return;
    canvas.setSelected(null);
    try {
      await pause(80);
      await Share.share({ url: await captureView(canvasRef.current) });
    } catch {
      onError(t("editor.shareStoryFailed"));
    }
  }

  return { share, shareStory, saving, hidden };
}
