import Ionicons from "@expo/vector-icons/Ionicons";
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from "expo-audio";
import { useEffect, useState } from "react";
import { Alert, Linking, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { safePause } from "@/lib/audio-safe";
import { t, type TKey } from "@/lib/i18n";
import { cleanRecording } from "@/lib/voice-clean";
import { VOICE_RECORDING } from "@/lib/voice-preset";

export interface VoiceTake {
  uri: string;
  ms: number;
  /** Efekt: çalma hızı (perde düzeltmesiz). */
  rate: number;
}

const MAX_MS = 15_000;

export const VOICE_EFFECTS: { labelKey: TKey; rate: number; icon: keyof typeof Ionicons.glyphMap }[] = [
  { labelKey: "voiceRecorder.effectNormal", rate: 1, icon: "mic-outline" },
  { labelKey: "voiceRecorder.effectHigh", rate: 1.45, icon: "happy-outline" },
  { labelKey: "voiceRecorder.effectDeep", rate: 0.72, icon: "skull-outline" },
  { labelKey: "voiceRecorder.effectFast", rate: 1.2, icon: "flash-outline" },
];

function configure(p: AudioPlayer, rate: number) {
  try {
    p.loop = false;
    // Efekt yoksa normal çalma (hız işlemi ses kalitesini bozmasın); efektte perde değişsin diye düzeltme kapalı.
    p.shouldCorrectPitch = rate === 1;
    p.setPlaybackRate(rate);
  } catch {
    // Kaynak henüz yüklenmedi ya da oynatıcı kaldırıldı.
  }
}

function playFromStart(p: AudioPlayer, rate: number) {
  configure(p, rate);
  try {
    p.seekTo(0);
    p.play();
  } catch {
    // Kaynak henüz yüklenmedi.
  }
}

/**
 * Meme seslendirmesi: en fazla 15 saniye kaydet, efekt seç (ince / kalın ses), dinle. Paylaşılınca meme gösterilirken
 * döngüde çalar.
 */
export function VoiceRecorder({
  value,
  onChange,
}: {
  value: VoiceTake | null;
  onChange: (v: VoiceTake | null) => void;
}) {
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const rec = useAudioRecorderState(recorder, 200);
  const [busy, setBusy] = useState(false);

  async function start() {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("voiceRecorder.micTitle"), t("voiceRecorder.micBody"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("voiceRecorder.settings"), onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    setBusy(true);
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      Alert.alert(t("voiceRecorder.startFailed"), t("voiceRecorder.tryAgain"));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    const ms = rec.durationMillis;
    await recorder.stop();
    // Kayıttan sonra ses hoparlörden çıksın (kayıt modunda iPhone ahizeye verir).
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (!recorder.uri || ms < 300) {
      Alert.alert(t("voiceRecorder.tooShortTitle"), t("voiceRecorder.tooShortBody"));
      return;
    }
    onChange({ uri: await cleanRecording(recorder.uri), ms: Math.min(ms, MAX_MS), rate: value?.rate ?? 1 });
  }

  // Süre dolunca kendiliğinden dur.
  const overLimit = rec.isRecording && rec.durationMillis >= MAX_MS;
  useEffect(() => {
    if (overLimit) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca sınır aşılınca
  }, [overLimit]);

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="mic" size={18} color={colors.accent} />
        <Text style={styles.title}>{t("voiceRecorder.title")}</Text>
        <Text style={styles.hint}>{t("voiceRecorder.hint")}</Text>
      </View>

      {rec.isRecording ? (
        <Pressable onPress={stop} style={[styles.recButton, styles.recording]}>
          <View style={styles.stopSquare} />
          <Text style={styles.recText}>
            {t("voiceRecorder.stopTimer", { sec: (rec.durationMillis / 1000).toFixed(1) })}
          </Text>
        </Pressable>
      ) : value ? (
        <TakeControls take={value} onChange={onChange} onRetake={start} />
      ) : (
        <Pressable onPress={start} disabled={busy} style={styles.recButton}>
          <View style={styles.recDot} />
          <Text style={styles.recText}>{t("voiceRecorder.record")}</Text>
        </Pressable>
      )}
    </View>
  );
}

function TakeControls({
  take,
  onChange,
  onRetake,
}: {
  take: VoiceTake;
  onChange: (v: VoiceTake | null) => void;
  onRetake: () => void;
}) {
  const player = useAudioPlayer(take.uri);
  const status = useAudioPlayerStatus(player);

  function setEffect(rate: number) {
    onChange({ ...take, rate });
    playFromStart(player, rate);
  }

  return (
    <View style={styles.take}>
      <View style={styles.row}>
        <Pressable
          onPress={() => (status.playing ? safePause(player) : playFromStart(player, take.rate))}
          style={styles.play}
          accessibilityRole="button"
          // 36 pt düğme: dokunma alanı 48 pt.
          hitSlop={6}
          accessibilityLabel={status.playing ? t("voiceRecorder.stop") : t("voiceRecorder.listen")}
        >
          <Ionicons name={status.playing ? "pause" : "play"} size={18} color={colors.text} />
        </Pressable>
        <Text style={styles.len}>{t("voiceRecorder.len", { sec: (take.ms / 1000).toFixed(1) })}</Text>
        <View style={styles.flex} />
        <Pressable onPress={onRetake} hitSlop={8}>
          <Text style={styles.link}>{t("voiceRecorder.retake")}</Text>
        </Pressable>
        <Pressable onPress={() => onChange(null)} hitSlop={8} accessibilityLabel={t("voiceRecorder.deleteVoice")}>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
        </Pressable>
      </View>
      <View style={styles.effects}>
        {VOICE_EFFECTS.map((e) => (
          <Pressable
            key={e.labelKey}
            onPress={() => setEffect(e.rate)}
            style={[styles.effect, take.rate === e.rate && styles.effectOn]}
          >
            <Ionicons name={e.icon} size={15} color={colors.text} />
            <Text style={styles.effectText}>{t(e.labelKey)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  hint: { color: colors.textMuted, fontSize: 12 },
  recButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  recording: { backgroundColor: colors.dangerFill },
  recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#ef4444" },
  stopSquare: { width: 12, height: 12, borderRadius: 2, backgroundColor: colors.text },
  recText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  take: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  play: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentFill,
  },
  len: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  flex: { flex: 1 },
  link: { color: colors.accent, fontSize: 13, fontWeight: "700" },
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
