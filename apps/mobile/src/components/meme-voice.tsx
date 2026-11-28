import Ionicons from "@expo/vector-icons/Ionicons";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from "expo-audio";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { getMemeAudio, type MemeAudio } from "@/lib/meme-audio";

// Aynı anda tek seslendirme çalsın: yeni başlayan öncekini durdurur.
let current: AudioPlayer | null = null;

/** Döngü + efekt (perde düzeltmesiz hız). Oynatıcı nesnesi bileşen dışında ayarlanır. */
function configure(p: AudioPlayer, rate: number) {
  p.loop = true;
  p.shouldCorrectPitch = false;
  p.setPlaybackRate(rate);
}

async function startOnly(p: AudioPlayer, rate: number) {
  if (current && current !== p) current.pause();
  current = p;
  await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  configure(p, rate);
  p.seekTo(0);
  p.play();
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
        <Ionicons name="mic" size={13} color="#fff" />
      </View>
    );
  }
  return <VoiceButton key={audio.url} audio={audio} />;
}

function VoiceButton({ audio }: { audio: MemeAudio }) {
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
    if (playing) player.pause();
    else startOnly(player, audio.rate);
  }

  return (
    <Pressable
      onPress={toggle}
      style={[styles.button, playing && styles.on]}
      hitSlop={10}
      accessibilityLabel={playing ? "Seslendirmeyi durdur" : "Seslendirmeyi dinle"}
    >
      <Ionicons name={playing ? "volume-high" : "mic"} size={18} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  on: { backgroundColor: "#7C3AED" },
  badge: { width: 24, height: 24, borderRadius: 12, right: 6, bottom: 6 },
});
