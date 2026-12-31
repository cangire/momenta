import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { HowToLink } from "@/components/how-to-link";
import { useLeaveGuard } from "@/components/leave-guard";
import { MediaLinkPicker } from "@/components/media-link-picker";
import { AiBox } from "@/components/meme-editor/ai-box";
import { CaptionPanel } from "@/components/meme-editor/caption-panel";
import { ClipPanel } from "@/components/meme-editor/clip-panel";
import type { Mode } from "@/components/meme-editor/constants";
import { CropBar } from "@/components/meme-editor/crop-bar";
import { useCutouts } from "@/components/meme-editor/cutout-box";
import { LayerTools } from "@/components/meme-editor/layer-tools";
import { ModeTabs } from "@/components/meme-editor/mode-tabs";
import { ScenePicker } from "@/components/meme-editor/scene-picker";
import { Stage } from "@/components/meme-editor/stage";
import { styles } from "@/components/meme-editor/styles";
import { TemplateRow } from "@/components/meme-editor/template-row";
import { TextEditSheet } from "@/components/meme-editor/text-edit-sheet";
import { useDraft } from "@/components/meme-editor/use-draft";
import { newLayerId, useLayers } from "@/components/meme-editor/use-layers";
import { useLook } from "@/components/meme-editor/use-look";
import { useMemeAi } from "@/components/meme-editor/use-meme-ai";
import { useShare } from "@/components/meme-editor/use-share";
import { useSource } from "@/components/meme-editor/use-source";
import { VoiceRecorder } from "@/components/voice-recorder";
import { colors } from "@/constants/colors";
import type { EditorTemplate } from "@/lib/editor-presets";
import { t } from "@/lib/i18n";
import { isKlipyUrl } from "@/lib/klipy";
import { useMemeFonts } from "@/lib/meme-fonts";
import { getMembershipStatus, isActive } from "@/lib/purchases";
import type { ViewHandle } from "@/lib/snapshot";
import { useRevealInput } from "@/lib/use-reveal-input";
import { videoAvailable } from "@/lib/video";
import { useAuth } from "@/providers/auth-provider";

/** Üretici üyelik: gelişmiş editör ve hareketli üretim (fragman dublajı, kendi videon, animasyonlu katman). */
function useCreator(userId: string | undefined): boolean {
  const [pro, setPro] = useState(false);
  useEffect(() => {
    if (!userId) return;
    getMembershipStatus(userId)
      .then((m) => setPro(isActive(m.creatorUntil)))
      .catch(() => {});
  }, [userId]);
  return pro;
}

/** Paylaşınca akışa: kişi attığını en üstte görür (meme sayfası yorumlarıyla "gönderilmemiş" gibi duruyordu). */
function goPosted(id: string) {
  router.dismissTo({ pathname: "/feed", params: { posted: id } });
}

/**
 * Meme yapıcı: içeriğin sahne karelerinden birini (ya da galeriden kendi resmini / GIF'ini) seç; üstüne istediğin
 * yere yazı, çıkartma ve fotoğraf (ör. kendini) ekle, sürükle / iki parmakla büyüt-döndür. Paylaşırken katmanlar
 * görsele basılır. GIF'lerde (hareket bozulmasın) klasik üst / alt yazı. Durumlar ve parçalar: components/meme-editor.
 */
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
  const userId = session?.user.id;
  const pro = useCreator(userId);
  const [error, setError] = useState<string | null>(null);
  const memeFonts = useMemeFonts();
  const canvasRef = useRef<ViewHandle>(null);

  const source = useSource({
    mediaId,
    image,
    video: videoParam,
    mode: modeParam,
    start:
      gifSlug && isKlipyUrl(gifUrl)
        ? { url: gifUrl!, aspect: Number(gifAspect) || 1, klipy: { slug: gifSlug, q: gifQuery ?? "" } }
        : null,
    onError: setError,
  });
  const { picked, videos, dub, spoiler } = source;
  const { draft, patch } = useDraft(preset?.take ?? null);
  const canvas = useLayers();
  const look = useLook(picked);
  const ai = useMemeAi({ picked, canvas, look, canvasRef, onError: setError });
  const cutouts = useCutouts(userId, setError);

  const [pickedMode, setMode] = useState<Mode>(modeParam === "dub" || modeParam === "own" ? modeParam : "image");
  // Hareketli üretim yalnızca Üretici'de: bağlantıyla kesit modunda açılsa da üretici değilse Anlık'ta kalır.
  const mode: Mode = pro ? pickedMode : "image";
  const modes: Mode[] = [
    "image",
    ...(videos.length > 0 ? (["dub"] as const) : []),
    ...(videoAvailable ? (["own"] as const) : []),
  ];

  // Kaynak spoiler'lıysa (spoiler olabilecek sahne / kare, spoiler işaretli memenin sesi) işaret zorunlu; sunucu da
  // aynı kuralla kaydeder. Nedeni kullanıcıya söylenir: Reels'teki spoiler'lı sahne mi, paylaşımın sesi mi.
  const dubVideo = videos.find((v) => v.key === (dub?.youtubeId ?? videos[0]?.key));
  const spoilerReason: "scene" | "sound" | null =
    (mode === "image" && picked?.spoiler) || (mode === "dub" && dubVideo?.spoiler)
      ? "scene"
      : soundSpoiler === "1"
        ? "sound"
        : null;
  const hasSpoiler = spoiler || spoilerReason !== null;

  // Yalnızca emek verilen şeyler sorulur; sahne seçip geri çıkmak serbest.
  const { guard, leave } = useLeaveGuard(
    canvas.layers.length > 0 ||
      !!(draft.top || draft.bottom || draft.caption).trim() ||
      draft.overlays.length > 0 ||
      !!draft.own ||
      !!dub?.take ||
      (!!draft.voice && draft.voice.uri !== preset?.take.uri),
  );
  const { share, shareStory, saving, hidden } = useShare({
    userId,
    mode,
    picked,
    dub,
    draft,
    canvas,
    look,
    canvasRef,
    mediaId: mediaId ?? draft.linked?.id ?? null,
    hasSpoiler,
    pro,
    onError: setError,
    onDone: (id) => leave(() => goPosted(id)),
  });

  function selectMode(m: Mode) {
    if (m !== "image" && !pro) return setError(t("editor.lockedMotion"));
    setError(null);
    setMode(m);
  }

  function applyTemplate(tpl: EditorTemplate) {
    if (tpl.key !== "classic" && !pro) return setError(t("editor.locked"));
    if (tpl.background) {
      source.setPicked({ url: "", aspect: tpl.aspect ?? 1, blank: tpl.background });
      look.setCrop(null);
    } else if (!picked || picked.blank) {
      return setError(t("memeNew.pickFromGallery"));
    }
    setError(null);
    const made = tpl.layers((k) => t(k)).map((l) => ({ ...l, id: newLayerId() }));
    canvas.setLayers(tpl.background ? made : (prev) => [...prev, ...made]);
    canvas.setSelected(made[0]?.id ?? null);
  }

  const isGif = picked?.local?.mimeType === "image/gif" || !!picked?.klipy;
  const klipyPick = mode === "image" ? (picked?.klipy ?? null) : null;
  // Yazı şeridi: kesitte ve KLIPY GIF'inde (yazı medyanın üstüne değil, şeride yazılır).
  const captionOn = (mode === "dub" && !!dub) || !!klipyPick;
  const composing = mode === "image" && !!picked && !isGif;
  const { editingLayer } = canvas;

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
          scrollEnabled={!canvas.dragging}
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
          <ModeTabs modes={modes} mode={mode} pro={pro} onSelect={selectMode} />
          <Stage
            mode={mode}
            source={source}
            canvas={canvas}
            look={look}
            draft={draft}
            patch={patch}
            hidden={hidden}
            isGif={isGif}
            mediaId={mediaId}
            preset={preset}
            canvasRef={canvasRef}
          />
          {composing && !picked.blank ? <CropBar look={look} onOpen={() => canvas.setSelected(null)} /> : null}
          {composing && !look.cropEditing ? (
            <AiBox
              aiHistory={ai.history}
              undoAi={ai.undo}
              aiText={ai.text}
              setAiText={ai.setText}
              aiBusy={ai.busy}
              aiReply={ai.reply}
              runAi={ai.run}
              locked={!pro}
            />
          ) : null}

          {mode === "dub" && dub ? (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{t("memeNew.clipSound")}</Text>
                <Text style={styles.muted}>{t("memeNew.clipSoundHint")}</Text>
              </View>
              <Switch
                value={draft.clipSound}
                onValueChange={(clipSound) => patch({ clipSound })}
                trackColor={{ true: colors.accent }}
              />
            </View>
          ) : null}
          {captionOn ? (
            <TextField
              placeholder={klipyPick ? t("klipy.caption") : t("memeNew.clipCaption")}
              value={draft.caption}
              onChangeText={(caption) => patch({ caption })}
              maxLength={120}
              multiline
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
            />
          ) : null}
          {captionOn && draft.caption.trim() ? (
            <CaptionPanel
              klipyPick={klipyPick}
              caption={draft.caption}
              captionStyle={draft.captionStyle}
              setCaptionStyle={(captionStyle) => patch({ captionStyle })}
              memeFonts={memeFonts}
            />
          ) : null}
          {mode !== "image" ? <ClipPanel mode={mode} pro={pro} dub={dub} draft={draft} patch={patch} /> : null}

          {mode === "image" && !isGif ? <TemplateRow pro={pro} onSelect={applyTemplate} /> : null}
          {composing ? (
            <LayerTools
              cutouts={cutouts}
              canvas={canvas}
              look={look}
              pro={pro}
              blank={!!picked.blank}
              onError={setError}
              onShareStory={shareStory}
            />
          ) : mode === "image" && !klipyPick ? (
            <View style={styles.fields}>
              <TextField
                placeholder={t("memeNew.topText")}
                value={draft.top}
                onChangeText={(top) => patch({ top })}
                maxLength={120}
              />
              <TextField
                placeholder={t("memeNew.bottomText")}
                value={draft.bottom}
                onChangeText={(bottom) => patch({ bottom })}
                maxLength={120}
              />
            </View>
          ) : null}

          {picked && mode === "image" && !klipyPick ? (
            <VoiceRecorder value={draft.voice} onChange={(voice) => patch({ voice })} />
          ) : null}
          {mode === "image" ? (
            <>
              <Text style={styles.section}>{t("memeNew.image")}</Text>
              <ScenePicker source={source} />
            </>
          ) : null}
          {!mediaId ? <MediaLinkPicker value={draft.linked} onChange={(linked) => patch({ linked })} /> : null}

          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{t("memeNew.spoiler")}</Text>
              <Text style={styles.muted}>{t("memeNew.spoilerHint")}</Text>
            </View>
            <Switch
              value={hasSpoiler}
              onValueChange={source.setSpoiler}
              disabled={spoilerReason !== null}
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
            onChange={(text) => canvas.patch(editingLayer.id, { text })}
            onClose={(empty) => {
              if (empty) canvas.remove(editingLayer.id);
              canvas.setEditing(null);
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
