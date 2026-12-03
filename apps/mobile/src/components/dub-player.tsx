import Ionicons from "@expo/vector-icons/Ionicons";
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect, useState } from "react";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { TimedOverlays, useLoopClock, type TimedOverlay } from "@/components/timed-overlays";
import { YouTubePlayer } from "@/components/youtube-player";
import type { MemeClip } from "@/lib/meme-audio";
import { safePause } from "@/lib/audio-safe";
import { t } from "@/lib/i18n";

function restart(p: AudioPlayer, rate: number) {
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
 * Sahne dublajı oynatıcısı: YouTube kesiti sessiz ve döngüde oynar; her tur başında seslendirme baştan çalar.
 * Dokununca duraklar / sürer. Bulunduğu kutuyu kaplar.
 */
export function DubPlayer({
  clip,
  audioUrl,
  rate,
  overlays,
}: {
  clip: MemeClip;
  audioUrl: string;
  rate: number;
  overlays?: TimedOverlay[] | null;
}) {
  const audio = useAudioPlayer(audioUrl);
  const [paused, setPaused] = useState(false);
  const [seek, setSeek] = useState<{ t: number; n: number } | null>(null);
  // Video gerçekten oynayana kadar (ve durunca) YouTube'un kendi ekranı yerine kapak görünsün.
  const [playing, setPlaying] = useState(false);
  // Zamanlı yazılar için tur başlangıcı.
  const [loopAt, setLoopAt] = useState<number | null>(null);
  const time = useLoopClock(loopAt, paused || !playing);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  }, []);

  function toggle() {
    if (paused) {
      // Sürdürünce tur baştan başlar (ses ile görüntü eşleşsin).
      setPaused(false);
      setSeek((s) => ({ t: clip.start, n: (s?.n ?? 0) + 1 }));
    } else {
      setPaused(true);
      safePause(audio);
    }
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <YouTubePlayer
        videoId={clip.youtubeId}
        muted
        paused={paused}
        segment={{ start: clip.start, end: clip.end }}
        cropChrome
        seekSignal={seek}
        onSegment={() => {
          if (!paused) restart(audio, rate);
          setLoopAt(Date.now());
        }}
        onPlayingChange={(p) => {
          setPlaying(p);
          if (!p) safePause(audio);
        }}
      />
      {playing && !paused ? <TimedOverlays overlays={overlays} time={time} /> : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={toggle}
        accessibilityLabel={paused ? t("dubEditor.play") : t("dubEditor.pause")}
      >
        {paused || !playing ? (
          <View style={StyleSheet.absoluteFill}>
            <Image
              source={`https://i.ytimg.com/vi/${clip.youtubeId}/hqdefault.jpg`}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
            <View style={styles.center}>
              {paused ? (
                <Ionicons name="play-circle" size={56} color="rgba(255,255,255,0.9)" />
              ) : (
                <ActivityIndicator color="#fff" />
              )}
            </View>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)" },
});
