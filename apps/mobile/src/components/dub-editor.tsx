import Ionicons from "@expo/vector-icons/Ionicons";
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  type AudioPlayer,
} from "expo-audio";
import { Image } from "expo-image";
import { useRef, useState } from "react";
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import type { VoiceTake } from "@/components/voice-recorder";
import { VOICE_EFFECTS } from "@/components/voice-recorder";
import { YouTubePlayer } from "@/components/youtube-player";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { trailerLangLabel } from "@/lib/trailer-lang";
import { t, type TKey } from "@/lib/i18n";
import type { MemeVideoChoice } from "@/lib/memes";
import { pickAudioFile } from "@/lib/audio-file";
import { safePause } from "@/lib/audio-safe";
import { cleanRecording } from "@/lib/voice-clean";
import { VOICE_RECORDING } from "@/lib/voice-preset";

export interface Dub {
  youtubeId: string;
  start: number;
  end: number;
  take: VoiceTake | null;
}

const MAX_LEN = 20;
const KIND_LABEL: Record<MemeVideoChoice["kind"], TKey> = {
  clip: "dubEditor.kindClip",
  trailer: "dubEditor.kindTrailer",
  featurette: "dubEditor.kindFeaturette",
};

const fmt = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
};

function playFrom(p: AudioPlayer, rate: number) {
  try {
    p.loop = false;
    // Efekt yoksa normal çalma (hız işlemi ses kalitesini bozmasın); efektte perde değişsin diye düzeltme kapalı.
    p.shouldCorrectPitch = rate === 1;
    p.setPlaybackRate(rate);
    p.seekTo(0);
    p.play();
  } catch {
    // Kaynak henüz yüklenmedi ya da oynatıcı kaldırıldı.
  }
}

/**
 * Sahne dublajı editörü: içeriğin videosunu seç, videoda gezip kesitin başını ve sonunu işaretle (en fazla 20 sn),
 * sonra kesit sessiz oynarken kendi sesini kaydet. Kayıt kesitle birlikte başlar ve kesit bitince durur.
 */
export function DubEditor({
  videos,
  value,
  onChange,
  preset = null,
  originalSound = true,
}: {
  videos: MemeVideoChoice[];
  value: Dub | null;
  onChange: (d: Dub | null) => void;
  /** Başka bir memeden alınan hazır ses ("Bu sesi kullan"). */
  preset?: { take: VoiceTake; label: string } | null;
  /** Kesitte videonun kendi sesi (kapatılmadıkça açık; kayıt sırasında hep kapalı, mikrofona karışmasın). */
  originalSound?: boolean;
}) {
  const videoId = value?.youtubeId ?? videos[0]?.key;
  // Dikey video (Shorts): oynatıcı kutusu da dikey (yatay kutuda küçük kalıyordu).
  const vertical = !!videos.find((v) => v.key === videoId)?.vertical;
  const [now, setNow] = useState(0);
  // Videoda gezme (sesli, tamamı) ya da kesiti izleme (sessiz döngü + seslendirme).
  const [browsing, setBrowsing] = useState(true);
  const [paused, setPaused] = useState(false);
  const [seek, setSeek] = useState<{ t: number; n: number } | null>(null);
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const armed = useRef(false);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const take = value?.take ?? null;
  const preview = useAudioPlayer(take?.uri ?? null);

  const start = value?.start ?? null;
  const end = value?.end ?? null;
  const hasSegment = start != null && end != null && end > start;

  function update(patch: Partial<Dub>) {
    if (!videoId) return;
    const base: Dub = value ?? {
      youtubeId: videoId,
      start: 0,
      end: 0,
      take: null,
    };
    onChange({ ...base, ...patch });
  }

  function pickVideo(key: string) {
    onChange({ youtubeId: key, start: 0, end: 0, take: null });
    setBrowsing(true);
    setPaused(false);
    setNow(0);
  }

  function jump(delta: number) {
    const t = Math.max(0, now + delta);
    setSeek((s) => ({ t, n: (s?.n ?? 0) + 1 }));
  }

  function markStart() {
    const s = Math.round(now * 10) / 10;
    const e = end != null && end > s && end - s <= MAX_LEN ? end : s + 5;
    update({ start: s, end: e, take: null });
  }

  function markEnd() {
    if (start == null || now <= start + 0.5) {
      Alert.alert(t("dubEditor.markStartFirst"), t("dubEditor.markEndAfter"));
      return;
    }
    update({
      end: Math.min(Math.round(now * 10) / 10, start + MAX_LEN),
      take: null,
    });
  }

  function watchSegment() {
    if (!hasSegment) return;
    setBrowsing(false);
    setPaused(false);
    setSeek((s) => ({ t: start!, n: (s?.n ?? 0) + 1 }));
  }

  async function record() {
    if (!hasSegment) return;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("dubEditor.micTitle"), t("dubEditor.micBody"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("dubEditor.settings"),
          onPress: () => Linking.openSettings(),
        },
      ]);
      return;
    }
    safePause(preview);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    // Kesit baştan başlayınca (onSegment) kayıt başlar; kesit süresi dolunca durur.
    armed.current = true;
    setRecording(true);
    setBrowsing(false);
    setPaused(false);
    setSeek((s) => ({ t: start!, n: (s?.n ?? 0) + 1 }));
  }

  async function finishRecording() {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    armed.current = false;
    const ms = recorder.currentTime * 1000;
    await recorder.stop();
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    }).catch(() => {});
    setRecording(false);
    if (!recorder.uri || ms < 300) return;
    update({
      take: {
        uri: await cleanRecording(recorder.uri),
        ms,
        rate: take?.rate ?? 1,
      },
    });
  }

  async function addFile() {
    if (!hasSegment) return;
    safePause(preview);
    const file = await pickAudioFile((end! - start!) * 1000);
    if (!file) return;
    update({ take: file });
    setBrowsing(false);
    setPaused(false);
    setSeek((s) => ({ t: start!, n: (s?.n ?? 0) + 1 }));
  }

  function onSegment() {
    if (armed.current && !stopTimer.current) {
      recorder.record();
      stopTimer.current = setTimeout(finishRecording, (end! - start!) * 1000);
      return;
    }
    if (!recording && take) playFrom(preview, take.rate);
  }

  if (!videoId) {
    return <Text style={styles.muted}>{t("dubEditor.noVideo")}</Text>;
  }

  return (
    <View style={styles.box}>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.videos}
      >
        {videos.map((v) => (
          <Pressable
            key={v.key}
            onPress={() => pickVideo(v.key)}
            style={styles.video}
          >
            <Image
              source={`https://i.ytimg.com/vi/${v.key}/mqdefault.jpg`}
              style={[styles.thumb, v.key === videoId && styles.thumbOn]}
              contentFit="cover"
            />
            <Text style={styles.videoLabel} numberOfLines={2}>
              {t(KIND_LABEL[v.kind])}
              {/* Fragmanın dil sürümleri: Dublaj / Altyazılı / İngilizce / JA… */}
              {v.kind === "trailer" && v.lang !== undefined
                ? ` · ${trailerLangLabel({ key: v.key, lang: v.lang ?? null, variant: v.variant })}`
                : ""}
              {v.spoiler ? ` · ${t("dubEditor.spoiler")}` : ""}
              {v.name ? ` · ${v.name}` : ""}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={[styles.player, vertical && styles.playerVertical]}>
        <YouTubePlayer
          videoId={videoId}
          // Kesitte videonun kendi sesi: kullanıcı kapatmadıkça açık; kayıt sırasında kapalı (mikrofona karışmasın).
          muted={!browsing && (recording || !originalSound)}
          paused={paused}
          segment={
            !browsing && hasSegment ? { start: start!, end: end! } : null
          }
          seekSignal={seek}
          vertical={vertical}
          onTime={setNow}
          onSegment={onSegment}
          onPlayingChange={(p) => {
            if (!p && !recording) safePause(preview);
          }}
        />
      </View>
      {/* Denetimler oynatıcının dışında (YouTube kuralı: oynatıcının üstüne katman konmaz). */}
      <View style={styles.playRow}>
        <Pressable
          onPress={() => !recording && setPaused((p) => !p)}
          style={styles.small}
          hitSlop={6}
          accessibilityLabel={paused ? t("dubEditor.play") : t("dubEditor.pause")}
        >
          <Ionicons name={paused ? "play" : "pause"} size={16} color={colors.text} />
          <Text style={styles.smallText}>{paused ? t("dubEditor.play") : t("dubEditor.pause")}</Text>
        </Pressable>
        {recording ? (
          <View style={styles.recInline}>
            <View style={styles.recDot} />
            <Text style={styles.recBadgeText}>{t("dubEditor.rec")}</Text>
          </View>
        ) : null}
      </View>

      {browsing ? (
        <>
          <View style={styles.timeRow}>
            <Pressable
              onPress={() => jump(-5)}
              style={styles.small}
              hitSlop={6}
            >
              <Ionicons name="play-back" size={16} color={colors.text} />
              <Text style={styles.smallText}>{t("dubEditor.sec5")}</Text>
            </Pressable>
            <Text style={styles.now}>{fmt(now)}</Text>
            <Pressable onPress={() => jump(5)} style={styles.small} hitSlop={6}>
              <Text style={styles.smallText}>{t("dubEditor.sec5")}</Text>
              <Ionicons name="play-forward" size={16} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.markRow}>
            <Pressable onPress={markStart} style={styles.mark}>
              <Text style={styles.markLabel}>{t("dubEditor.start")}</Text>
              <Text style={styles.markValue}>
                {start != null && hasSegment ? fmt(start) : t("dubEditor.mark")}
              </Text>
            </Pressable>
            <Pressable onPress={markEnd} style={styles.mark}>
              <Text style={styles.markLabel}>{t("dubEditor.end")}</Text>
              <Text style={styles.markValue}>
                {end != null && hasSegment ? fmt(end) : t("dubEditor.mark")}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.muted}>
            {t("dubEditor.markHint", { max: MAX_LEN })}
          </Text>
          {hasSegment ? (
            <Pressable onPress={watchSegment} style={styles.primary}>
              <Ionicons name="repeat" size={18} color={colors.text} />
              <Text style={styles.primaryText}>
                {t("dubEditor.goClip", { sec: (end! - start!).toFixed(1) })}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          <View style={styles.row}>
            <Pressable
              onPress={() => setBrowsing(true)}
              disabled={recording}
              hitSlop={6}
            >
              <Text style={styles.link}>{t("dubEditor.changeClip")}</Text>
            </Pressable>
            <View style={styles.flex} />
            <Text style={styles.muted}>
              {fmt(start ?? 0)} – {fmt(end ?? 0)}
            </Text>
          </View>
          {recording ? (
            <Pressable
              onPress={finishRecording}
              style={[styles.primary, styles.stop]}
            >
              <View style={styles.stopSquare} />
              <Text style={styles.primaryText}>{t("dubEditor.stop")}</Text>
            </Pressable>
          ) : (
            <Pressable onPress={record} style={styles.primary}>
              <View style={styles.recDot} />
              <Text style={styles.primaryText}>
                {take ? t("dubEditor.redub") : t("dubEditor.dub")}
              </Text>
            </Pressable>
          )}
          {preset && !recording && take?.uri !== preset.take.uri ? (
            <Pressable
              onPress={() => {
                update({
                  take: {
                    ...preset.take,
                    ms: Math.min(
                      preset.take.ms || 20000,
                      (end! - start!) * 1000,
                    ),
                  },
                });
                setBrowsing(false);
                setPaused(false);
                setSeek((s) => ({ t: start!, n: (s?.n ?? 0) + 1 }));
              }}
              style={styles.secondary}
            >
              <Ionicons name="musical-note" size={16} color={colors.accent} />
              <Text style={styles.secondaryText}>
                {t("dubEditor.usePreset", { label: preset.label })}
              </Text>
            </Pressable>
          ) : null}
          {recording ? null : (
            <Pressable onPress={addFile} style={styles.secondary}>
              <Ionicons
                name="musical-notes-outline"
                size={16}
                color={colors.text}
              />
              <Text style={styles.secondaryText}>{t("dubEditor.addFile")}</Text>
            </Pressable>
          )}
          <Text style={styles.muted}>{t("dubEditor.recHint")}</Text>
          {take && !recording ? (
            <View style={styles.effects}>
              {VOICE_EFFECTS.map((e) => (
                <Pressable
                  key={e.labelKey}
                  onPress={() => {
                    update({ take: { ...take, rate: e.rate } });
                    setSeek((s) => ({ t: start!, n: (s?.n ?? 0) + 1 }));
                  }}
                  style={[
                    styles.effect,
                    take.rate === e.rate && styles.effectOn,
                  ]}
                >
                  <Ionicons name={e.icon} size={15} color={colors.text} />
                  <Text style={styles.effectText}>{t(e.labelKey)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  playRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  recInline: { flexDirection: "row", alignItems: "center", gap: 6 },
  box: { gap: 12 },
  videos: { gap: 8 },
  video: { width: 132, gap: 4 },
  thumb: {
    width: 132,
    height: 74,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  thumbOn: { borderWidth: 3, borderColor: colors.accent },
  videoLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  playerVertical: { width: "58%", aspectRatio: 9 / 16, alignSelf: "center" },
  player: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#000",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  recBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(127,29,29,0.9)",
  },
  recBadgeText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  now: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fonts.display,
    fontVariant: ["tabular-nums"],
  },
  small: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  smallText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  markRow: { flexDirection: "row", gap: 10 },
  mark: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  markLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  markValue: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  primary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: colors.accentFill,
  },
  stop: { backgroundColor: colors.dangerFill },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  primaryText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  recDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#ef4444",
  },
  stopSquare: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: colors.text,
  },
  row: { flexDirection: "row", alignItems: "center" },
  flex: { flex: 1 },
  link: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  effects: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  effect: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  effectOn: { backgroundColor: colors.accentFill },
  effectText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
