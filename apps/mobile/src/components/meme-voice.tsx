import Ionicons from "@expo/vector-icons/Ionicons";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from "expo-audio";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors, night } from "@/constants/colors";
import { DubPlayer } from "@/components/dub-player";
import { LazyOwnVideoPlayer } from "@/components/own-video-lazy";
import { getMemeAudio, type MemeAudio } from "@/lib/meme-audio";
import { videoAvailable } from "@/lib/video";
import { safePause } from "@/lib/audio-safe";
import { t } from "@/lib/i18n";

// Aynı anda tek seslendirme çalsın: yeni başlayan öncekini durdurur.
let current: AudioPlayer | null = null;

/** Döngü + efekt (perde düzeltmesiz hız). Oynatıcı nesnesi bileşen dışında ayarlanır. */
function configure(p: AudioPlayer, rate: number) {
  try {
    p.loop = true;
    // Efekt yoksa normal çalma (hız işlemi ses kalitesini bozmasın); efektte perde değişsin diye düzeltme kapalı.
    p.shouldCorrectPitch = rate === 1;
    p.setPlaybackRate(rate);
  } catch {
    // Kaynak henüz yüklenmedi ya da oynatıcı kaldırıldı.
  }
}

async function startOnly(p: AudioPlayer, rate: number) {
  if (current && current !== p) safePause(current);
  current = p;
  await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  configure(p, rate);
  try {
    p.seekTo(0);
    p.play();
  } catch {
    // Kaynak henüz yüklenmedi ya da oynatıcı kaldırıldı.
  }
}

/**
 * Memenin seslendirmesi: köşede hoparlör düğmesi; dokununca döngüde çalar (efekt: çalma hızı, perde düzeltmesiz).
 * `badge`: yalnızca "sesli" işareti (küçük kutucuklarda; dokunma üst bileşene geçer).
 */
export function MemeVoice({
  memeId,
  audio: given,
  mode = "play",
}: {
  memeId?: string;
  /** Doğrudan ses (editör önizlemesi); yoksa memeId ile alınır. */
  audio?: MemeAudio | null;
  mode?: "play" | "badge";
}) {
  const [fetched, setFetched] = useState<{ id: string; audio: MemeAudio | null } | null>(null);
  useEffect(() => {
    if (given !== undefined || !memeId) return;
    let cancelled = false;
    getMemeAudio(memeId).then((a) => !cancelled && setFetched({ id: memeId, audio: a }));
    return () => {
      cancelled = true;
    };
  }, [memeId, given]);

  const audio = given !== undefined ? given : fetched && fetched.id === memeId ? fetched.audio : null;
  if (!audio) return null;
  if (mode === "badge") {
    return (
      <View style={[styles.button, styles.badge]} pointerEvents="none">
        <Ionicons name={audio.clip ? "film" : audio.video ? "videocam" : "mic"} size={13} color="#fff" />
      </View>
    );
  }
  if (audio.clip || (audio.video && videoAvailable))
    return <DubOverlay key={audio.url ?? audio.clip?.youtubeId} audio={audio} />;
  if (!audio.url) return null;
  return <VoiceButton key={audio.url} audio={{ ...audio, url: audio.url }} />;
}

function VoiceButton({ audio }: { audio: MemeAudio & { url: string } }) {
  const player = useAudioPlayer(audio.url);
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;

  useEffect(() => {
    configure(player, audio.rate);
  }, [player, audio.rate]);

  useEffect(
    () => () => {
      if (current === player) current = null;
    },
    [player],
  );

  function toggle() {
    if (playing) safePause(player);
    else startOnly(player, audio.rate);
  }

  return (
    <Pressable
      onPress={toggle}
      style={[styles.button, playing && styles.on]}
      hitSlop={10}
      accessibilityLabel={playing ? t("memeVoice.stop") : t("memeVoice.listen")}
    >
      <Ionicons name={playing ? "volume-high" : "mic"} size={18} color="#fff" />
    </Pressable>
  );
}

/** Dublajlı sahne: kapakta "Dublajı izle"; dokununca kesit sessiz ve döngüde oynar, seslendirme üstünde çalar. */
function DubOverlay({ audio }: { audio: MemeAudio }) {
  const [open, setOpen] = useState(false);
  if (open && audio.clip)
    return (
      <DubPlayer
        clip={audio.clip}
        audioUrl={audio.url}
        rate={audio.rate}
        originalSound={audio.clipSound ?? !audio.url}
        overlays={audio.overlays}
      />
    );
  if (open && audio.video && audio.url)
    return (
      <LazyOwnVideoPlayer videoUrl={audio.video} audioUrl={audio.url} rate={audio.rate} overlays={audio.overlays} />
    );
  return (
    <Pressable
      style={styles.dubCover}
      onPress={() => setOpen(true)}
      accessibilityLabel={audio.url ? t("memeVoice.watchDub") : t("memeVoice.watchClip")}
    >
      <View style={styles.dubPill}>
        <Ionicons name="play" size={16} color="#fff" />
        <Text style={styles.dubText}>{audio.url ? t("memeVoice.watchDub") : t("memeVoice.watchClip")}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dubCover: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  dubPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    // Görselin üstünde beyaz yazı: gündüzün açık dolgusunda okunmaz.
    backgroundColor: night.accentFill,
  },
  dubText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  button: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  on: { backgroundColor: colors.accentFill },
  badge: { width: 24, height: 24, borderRadius: 12, right: 6, bottom: 6 },
});
