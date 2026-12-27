import { Image } from "expo-image";
import type { ComponentProps, RefObject } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { KlipyWatermark } from "@/components/chat-gif";
import { CropBox } from "@/components/crop-box";
import { DubEditor } from "@/components/dub-editor";
import { LoadError } from "@/components/load-error";
import { MemeCanvas } from "@/components/meme-canvas";
import { CaptionBand, MemeView } from "@/components/meme-view";
import { LazyOwnVideoEditor } from "@/components/own-video-lazy";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import type { ViewHandle } from "@/lib/snapshot";

import type { Mode } from "./constants";
import { styles } from "./styles";
import type { Draft, PatchDraft } from "./use-draft";
import type { Layers } from "./use-layers";
import type { Look } from "./use-look";
import type { Source } from "./use-source";

/** Ekranın üstündeki çalışma alanı: video editörü, kırpma kutusu, tuval ya da ön izleme. */
export function Stage({
  mode,
  source,
  canvas,
  look,
  draft,
  patch,
  hidden,
  isGif,
  mediaId,
  preset,
  canvasRef,
}: {
  mode: Mode;
  source: Source;
  canvas: Layers;
  look: Look;
  draft: Draft;
  patch: PatchDraft;
  /** Paylaşırken resme basılmayacak (animasyonlu) katmanlar. */
  hidden: string[];
  isGif: boolean;
  mediaId?: string;
  /** "Bu sesi kullan" ile gelen ses. */
  preset: ComponentProps<typeof DubEditor>["preset"];
  canvasRef: RefObject<ViewHandle | null>;
}) {
  const { picked } = source;
  return mode === "own" ? (
    <LazyOwnVideoEditor value={draft.own} onChange={(own) => patch({ own })} preset={preset} />
  ) : mode === "dub" ? (
    <DubEditor
      videos={source.videos}
      value={source.dub}
      onChange={source.pickDub}
      preset={preset}
      originalSound={draft.clipSound}
    />
  ) : picked && !isGif && look.cropEditing && !picked.blank ? (
    <CropBox imageUrl={picked.url} aspect={picked.aspect} value={look.region} onChange={look.setRegion} />
  ) : picked && !isGif ? (
    <MemeCanvas
      imageUrl={picked.blank ? null : picked.url}
      background={picked.blank}
      filter={look.filter}
      frame={look.frame}
      region={look.region}
      imageAspect={picked.aspect}
      hidden={hidden}
      aspect={look.aspect}
      layers={canvas.layers}
      selected={canvas.selected}
      onSelect={canvas.setSelected}
      onChange={(l) => canvas.setLayers((prev) => prev.map((x) => (x.id === l.id ? l : x)))}
      onDelete={canvas.remove}
      onGesture={canvas.setDragging}
      onEdit={canvas.setEditing}
      canvasRef={canvasRef}
    />
  ) : picked?.klipy ? (
    // GIF orijinal adresinden, olduğu gibi; yorum GIF'in dışındaki şeritte.
    <View style={styles.klipyPreview}>
      {draft.caption.trim() ? <CaptionBand text={draft.caption} style={draft.captionStyle} width={340} /> : null}
      <View>
        <Image source={picked.url} style={{ width: "100%", aspectRatio: picked.aspect }} contentFit="cover" />
        <KlipyWatermark size={40} />
      </View>
    </View>
  ) : picked ? (
    <MemeView meme={{ imageUrl: picked.url, aspect: picked.aspect, topText: draft.top, bottomText: draft.bottom }} />
  ) : (
    <View style={styles.placeholder}>
      {source.images === null && source.failed ? (
        <LoadError onRetry={source.retry} />
      ) : source.images === null && mediaId ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <Text style={styles.muted}>{t("memeNew.pickFromGallery")}</Text>
      )}
    </View>
  );
}
