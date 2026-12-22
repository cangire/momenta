// Bu dosya expo-video'yu doğrudan içe aktarır: yalnızca `videoAvailable` iken, own-video-lazy.tsx üzerinden yüklenir.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEventListener } from "expo";
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  type AudioPlayer,
} from "expo-audio";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { VOICE_EFFECTS, type VoiceTake } from "@/components/voice-recorder";
import { TimedOverlays, useLoopClock, type TimedOverlay } from "@/components/timed-overlays";
import { colors } from "@/constants/colors";
import { pickAudioFile } from "@/lib/audio-file";
import { safePause } from "@/lib/audio-safe";
import { t } from "@/lib/i18n";
import { cleanRecording } from "@/lib/voice-clean";
import { VOICE_RECORDING } from "@/lib/voice-preset";

/** Başka bir memeden alınan hazır ses ("Bu sesi kullan"). */
export interface PresetSound {
  take: VoiceTake;
  label: string;
}

export interface OwnDub {
  uri: string;
  width: number;
  height: number;
  durationMs: number;
  /** Galerideki kaynak videonun kimliği: aynı videodan yapılan memeler tek sahne sayılır. */
  source: string;
  take: VoiceTake | null;
}

const MAX_MS = 20_000;

/**
 * Videonun kendi sesi hiç çalmasın: kullanıcı videolarının ortam sesi hışırtılı olabiliyor ve "sessiz" tek başına
 * her durumda yetmedi (seslendirmenin arkasında cızırtı olarak duyuluyordu). Sessiz + ses 0 + diğer seslerle karışık
 * (videonun ses oturumunu ele geçirip seslendirmeyi bozmasın).
 */
function setup(p: VideoPlayer) {
  p.muted = true;
  p.volume = 0;
  p.audioMixingMode = "mixWithOthers";
  p.loop = false;
}

function restartVideo(p: VideoPlayer) {
  try {
    p.muted = true;
    p.volume = 0;
    p.currentTime = 0;
    p.play();
  } catch {
    // oynatıcı kaldırıldı
  }
}

function pauseVideo(p: VideoPlayer) {
  try {
    p.pause();
  } catch {
    // oynatıcı kaldırıldı
  }
}

function playAudio(p: AudioPlayer, rate: number) {
  try {
    p.loop = false;
    // Efekt yoksa normal çalma (hız işlemi ses kalitesini bozmasın); efektte perde değişsin diye düzeltme kapalı.
    p.shouldCorrectPitch = rate === 1;
    p.setPlaybackRate(rate);
    p.seekTo(0);
    p.play();
  } catch {
    // kaynak yüklenmedi
  }
}

/** Paylaşılan "kendi videon" dublajı: video sessiz döngüde, seslendirme her turda baştan. Dokun: durdur / sürdür. */
export function OwnVideoDubPlayer({
  videoUrl,
  audioUrl,
  rate,
  overlays,
}: {
  videoUrl: string;
  audioUrl: string;
  rate: number;
  overlays?: TimedOverlay[] | null;
}) {
  const audio = useAudioPlayer(audioUrl);
  const player = useVideoPlayer(videoUrl, (p) => {
    setup(p);
    p.play();
  });
  const [paused, setPaused] = useState(false);
  const [started, setStarted] = useState(false);
  const [loopAt, setLoopAt] = useState<number | null>(null);
  const time = useLoopClock(loopAt, paused);

  useEventListener(player, "playingChange", ({ isPlaying }) => {
    if (isPlaying && !started) {
      setStarted(true);
      setLoopAt(Date.now());
      setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      playAudio(audio, rate);
    }
  });
  useEventListener(player, "playToEnd", () => {
    restartVideo(player);
    playAudio(audio, rate);
    setLoopAt(Date.now());
  });

  function toggle() {
    if (paused) {
      setPaused(false);
      restartVideo(player);
      playAudio(audio, rate);
      setLoopAt(Date.now());
    } else {
      setPaused(true);
      pauseVideo(player);
      safePause(audio);
    }
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
      {started && !paused ? <TimedOverlays overlays={overlays} time={time} /> : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={toggle}
        accessibilityLabel={paused ? t("ownVideo.play") : t("ownVideo.pause")}
      >
        {paused || !started ? (
          <View style={styles.center}>
            {paused ? (
              <Ionicons name="play-circle" size={56} color="rgba(255,255,255,0.9)" />
            ) : (
              <ActivityIndicator color="#fff" />
            )}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

/** Editör: galeriden video seç (en fazla 20 sn, iPhone kırpma ekranı açılır), video sessiz oynarken seslendir. */
export function OwnVideoDubEditor({
  value,
  onChange,
  preset = null,
}: {
  value: OwnDub | null;
  onChange: (v: OwnDub | null) => void;
  preset?: PresetSound | null;
}) {
  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      allowsEditing: true,
      videoMaxDuration: 20,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
      // Yüklemeden önce sıkıştır (20 sn 4K video 100 MB'ı geçebiliyor; 960×540 birkaç MB).
      videoExportPreset: ImagePicker.VideoExportPreset.H264_960x540,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    const durationMs = a.duration ?? 0;
    if (durationMs > MAX_MS + 500) {
      Alert.alert(t("ownVideo.tooLongTitle"), t("ownVideo.tooLongBody"));
      return;
    }
    if ((a.fileSize ?? 0) > 30 * 1024 * 1024) {
      Alert.alert(t("ownVideo.tooBigTitle"), t("ownVideo.tooBigBody"));
      return;
    }
    const source = a.assetId ?? `${Math.round(durationMs / 500)}-${a.width}x${a.height}`;
    // Hazır ses seçiliyse video seçilir seçilmez o konur.
    const take = preset ? { ...preset.take, ms: Math.min(preset.take.ms || MAX_MS, durationMs || MAX_MS) } : null;
    onChange({ uri: a.uri, width: a.width || 16, height: a.height || 9, durationMs, source, take });
  }

  if (!value) {
    return (
      <View style={styles.box}>
        <Pressable onPress={pick} style={styles.pick}>
          <Ionicons name="videocam-outline" size={28} color={colors.accent} />
          <Text style={styles.pickText}>{t("ownVideo.pickFromGallery")}</Text>
          <Text style={styles.muted}>{t("ownVideo.pickHint")}</Text>
        </Pressable>
      </View>
    );
  }
  return <EditorWithVideo key={value.uri} value={value} onChange={onChange} onRepick={pick} preset={preset} />;
}

function EditorWithVideo({
  value,
  onChange,
  onRepick,
  preset,
}: {
  value: OwnDub;
  onChange: (v: OwnDub | null) => void;
  onRepick: () => void;
  preset: PresetSound | null;
}) {
  const player = useVideoPlayer(value.uri, (p) => {
    setup(p);
    p.play();
  });
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const preview = useAudioPlayer(value.take?.uri ?? null);
  const [recording, setRecording] = useState(false);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const take = value.take;
  const aspect = Math.min(16 / 9, Math.max(9 / 16, value.width / value.height));

  useEventListener(player, "playToEnd", () => {
    if (recording) return;
    restartVideo(player);
    if (take) playAudio(preview, take.rate);
  });

  async function record() {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("ownVideo.micTitle"), t("ownVideo.micBody"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("ownVideo.settings"), onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    safePause(preview);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    setRecording(true);
    restartVideo(player);
    recorder.record();
    stopTimer.current = setTimeout(finish, Math.min(MAX_MS, value.durationMs || MAX_MS));
  }

  async function finish() {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    const ms = recorder.currentTime * 1000;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    setRecording(false);
    if (!recorder.uri || ms < 300) return;
    onChange({ ...value, take: { uri: await cleanRecording(recorder.uri), ms, rate: take?.rate ?? 1 } });
    restartVideo(player);
  }

  async function addFile() {
    safePause(preview);
    const file = await pickAudioFile(Math.min(MAX_MS, value.durationMs || MAX_MS));
    if (!file) return;
    onChange({ ...value, take: file });
    restartVideo(player);
  }

  return (
    <View style={styles.box}>
      <View style={[styles.video, { aspectRatio: aspect }]}>
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
        {recording ? (
          <View style={styles.recBadge}>
            <View style={styles.recDot} />
            <Text style={styles.recBadgeText}>{t("ownVideo.rec")}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.row}>
        <Pressable onPress={onRepick} disabled={recording} hitSlop={6}>
          <Text style={styles.link}>{t("ownVideo.pickOther")}</Text>
        </Pressable>
        <View style={styles.flex} />
        <Text style={styles.muted}>{t("ownVideo.len", { sec: (value.durationMs / 1000).toFixed(1) })}</Text>
      </View>
      {recording ? (
        <Pressable onPress={finish} style={[styles.primary, styles.stop]}>
          <View style={styles.stopSquare} />
          <Text style={styles.primaryText}>{t("ownVideo.stop")}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={record} style={styles.primary}>
          <View style={styles.recDot} />
          <Text style={styles.primaryText}>{take ? t("ownVideo.redub") : t("ownVideo.dub")}</Text>
        </Pressable>
      )}
      {preset && !recording && take?.uri !== preset.take.uri ? (
        <Pressable
          onPress={() => {
            onChange({
              ...value,
              take: { ...preset.take, ms: Math.min(preset.take.ms || MAX_MS, value.durationMs || MAX_MS) },
            });
            restartVideo(player);
          }}
          style={styles.secondary}
        >
          <Ionicons name="musical-note" size={16} color={colors.accent} />
          <Text style={styles.secondaryText}>{t("ownVideo.usePreset", { label: preset.label })}</Text>
        </Pressable>
      ) : null}
      {recording ? null : (
        <Pressable onPress={addFile} style={styles.secondary}>
          <Ionicons name="musical-notes-outline" size={16} color={colors.text} />
          <Text style={styles.secondaryText}>{t("ownVideo.addFile")}</Text>
        </Pressable>
      )}
      <Text style={styles.muted}>{t("ownVideo.recHint")}</Text>
      {take && !recording ? (
        <View style={styles.effects}>
          {VOICE_EFFECTS.map((e) => (
            <Pressable
              key={e.labelKey}
              onPress={() => {
                onChange({ ...value, take: { ...take, rate: e.rate } });
                restartVideo(player);
                playAudio(preview, e.rate);
              }}
              style={[styles.effect, take.rate === e.rate && styles.effectOn]}
            >
              <Ionicons name={e.icon} size={15} color={colors.text} />
              <Text style={styles.effectText}>{t(e.labelKey)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  pick: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 28,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  pickText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  video: { width: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "#000" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)" },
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
  row: { flexDirection: "row", alignItems: "center" },
  flex: { flex: 1 },
  link: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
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
  recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#ef4444" },
  stopSquare: { width: 12, height: 12, borderRadius: 2, backgroundColor: colors.text },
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
