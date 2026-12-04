import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { TimedOverlay } from "@/components/timed-overlays";
import { YouTubePlayer } from "@/components/youtube-player";
import type { MemeClip } from "@/lib/meme-audio";
import { safePause } from "@/lib/audio-safe";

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
 * Kesit oynatıcısı: YouTube kesiti döngüde oynar. Seslendirme varsa video sessiz, her tur başında ses baştan çalar;
 * yoksa YouTube'un kendi sesiyle.
 * Dokununca duraklar / sürer. Bulunduğu kutuyu kaplar.
 */
export function DubPlayer({
  clip,
  audioUrl,
  rate,
  originalSound = !audioUrl,
}: {
  clip: MemeClip;
  /** Seslendirme; yoksa kesit YouTube'un kendi sesiyle oynar. */
  audioUrl: string | null;
  rate: number;
  /** Videonun kendi sesi (seslendirme varken de açık olabilir). */
  originalSound?: boolean;
  /**
   * Zamanlı yazılar YouTube oynatıcısının üstüne çizilmez (YouTube kuralları: oynatıcının önünde katman olamaz);
   * yalnızca kendi videon memelerinde gösterilir.
   */
  overlays?: TimedOverlay[] | null;
}) {
  const audio = useAudioPlayer(audioUrl);
  const [seek, setSeek] = useState<{ t: number; n: number } | null>(null);
  // YouTube denetimiyle duraklatıldı mı (sürdürünce tur baştan başlar; ses ile görüntü eşleşsin).
  const wasPaused = useRef(false);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  }, []);

  return (
    <View style={StyleSheet.absoluteFill}>
      <YouTubePlayer
        videoId={clip.youtubeId}
        muted={!originalSound}
        segment={{ start: clip.start, end: clip.end }}
        // Duraklat / oynat YouTube'un kendi denetimleriyle (oynatıcının üstüne katman konmaz).
        controls
        seekSignal={seek}
        onSegment={() => audioUrl && restart(audio, rate)}
        onPlayingChange={(p) => {
          if (!p) {
            wasPaused.current = true;
            if (audioUrl) safePause(audio);
          } else if (wasPaused.current) {
            wasPaused.current = false;
            setSeek((s) => ({ t: clip.start, n: (s?.n ?? 0) + 1 }));
            if (audioUrl) restart(audio, rate);
          }
        }}
      />
    </View>
  );
}
