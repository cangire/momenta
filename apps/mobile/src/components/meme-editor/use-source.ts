import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";

import type { Dub } from "@/components/dub-editor";
import { t } from "@/lib/i18n";
import { getMediaImages, type MemeImageChoice, type MemeVideoChoice } from "@/lib/memes";

import type { Picked } from "./constants";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Memenin malzemesi: içeriğin kareleri ve videoları, seçilen görsel, seçilen kesit ve spoiler işareti (spoiler olabilecek
 * sahne seçilince kendiliğinden açılır, kapatılabilir).
 */
export function useSource({
  mediaId,
  image,
  video,
  mode,
  start,
  onError,
}: {
  mediaId?: string;
  /** Editör bu kareyle açılsın. */
  image?: string;
  /** Reels'teki sahneden "Kesit yap": bu video seçili açılır. */
  video?: string;
  mode?: string;
  /** Hazır görsel (KLIPY GIF'i). */
  start: Picked | null;
  onError: (message: string | null) => void;
}) {
  const [images, setImages] = useState<MemeImageChoice[] | null>(null);
  const [videos, setVideos] = useState<MemeVideoChoice[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(start);
  // Sahne dublajı: içeriğin videosundan bir kesit + seslendirme.
  const [dub, setDub] = useState<Dub | null>(null);
  const [spoiler, setSpoiler] = useState(false);

  useEffect(() => {
    // İçeriğe bağlı olmayan (Sizden gelenler) meme: yalnızca galeriden.
    if (!mediaId) return;
    let cancelled = false;
    getMediaImages(mediaId)
      .then(({ images: list, videos: vids }) => {
        if (cancelled) return;
        setImages(list);
        setVideos(vids);
        const first = (video && vids.find((v) => v.key === video)) || vids[0];
        if (video && first?.key === video) setDub((d) => d ?? { youtubeId: video, start: 0, end: 0, take: null });
        if (first?.spoiler && mode === "dub") setSpoiler(true);
        setPicked((p) => p ?? list.find((i) => i.url === image) ?? list[0] ?? null);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [mediaId, image, video, mode, attempt]);

  async function pickFromGallery() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      // GIF'ler GIF olarak kalsın (iOS aksi halde JPEG'e çevirebiliyor).
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    if ((a.fileSize ?? 0) > MAX_BYTES) return onError(t("memeNew.imageTooBig"));
    onError(null);
    setPicked({
      url: a.uri,
      aspect: a.width && a.height ? a.width / a.height : 1,
      local: { uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" },
    });
  }

  return {
    images,
    videos,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
    picked,
    setPicked,
    pickImage: (img: MemeImageChoice) => {
      setPicked(img);
      if (img.spoiler) setSpoiler(true);
    },
    pickFromGallery,
    dub,
    pickDub: (d: Dub | null) => {
      setDub(d);
      if (d && videos.find((v) => v.key === d.youtubeId)?.spoiler) setSpoiler(true);
    },
    spoiler,
    setSpoiler,
  };
}
export type Source = ReturnType<typeof useSource>;
