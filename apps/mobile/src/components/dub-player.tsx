import Ionicons from "@expo/vector-icons/Ionicons";
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { YouTubePlayer } from "@/components/youtube-player";
import type { MemeClip } from "@/lib/meme-audio";
import { safePause } from "@/lib/audio-safe";

function restart(p: AudioPlayer, rate: number) {
  try {
    p.loop = false;
    p.shouldCorrectPitch = false;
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
export function DubPlayer({ clip, audioUrl, rate }: { clip: MemeClip; audioUrl: string; rate: number }) {
  const audio = useAudioPlayer(audioUrl);
  const [paused, setPaused] = useState(false);
  const [seek, setSeek] = useState<{ t: number; n: number } | null>(null);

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
        seekSignal={seek}
        onSegment={() => {
          if (!paused) restart(audio, rate);
        }}
        onPlayingChange={(p) => {
          if (!p) safePause(audio);
        }}
      />
      <Pressable style={StyleSheet.absoluteFill} onPress={toggle} accessibilityLabel={paused ? "Oynat" : "Duraklat"}>
        {paused ? (
          <View style={styles.center}>
            <Ionicons name="play-circle" size={56} color="rgba(255,255,255,0.9)" />
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)" },
});
