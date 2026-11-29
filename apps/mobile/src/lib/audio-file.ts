import { createAudioPlayer } from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { Alert } from "react-native";

import type { VoiceTake } from "@/components/voice-recorder";

const MAX_BYTES = 10 * 1024 * 1024;
const EXT_OK = /\.(mp3|m4a|aac|wav)$/i;

/** Ses dosyasının süresi (ms); okunamazsa null. Oynatıcı kısa süre açılıp kapatılır. */
function readDuration(uri: string): Promise<number | null> {
  return new Promise((resolve) => {
    const player = createAudioPlayer(uri);
    let done = false;
    const finish = (ms: number | null) => {
      if (done) return;
      done = true;
      sub.remove();
      clearTimeout(timer);
      try {
        player.remove();
      } catch {
        // zaten kaldırılmış
      }
      resolve(ms);
    };
    const sub = player.addListener("playbackStatusUpdate", (s) => {
      if (s.isLoaded && s.duration > 0) finish(Math.round(s.duration * 1000));
    });
    const timer = setTimeout(() => finish(player.duration > 0 ? Math.round(player.duration * 1000) : null), 4000);
  });
}

/**
 * Dosyalardan ses seç (müzik, ses efekti, hazır kayıt): videonun / kesitin sesi yerine çalınır. Kesitten uzunsa
 * yalnızca kesit kadarı çalar. Seçilmezse ya da uygun değilse null.
 */
export async function pickAudioFile(maxMs: number): Promise<VoiceTake | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ["audio/*"], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  if (!EXT_OK.test(a.name ?? a.uri)) {
    Alert.alert("Bu ses dosyası desteklenmiyor", "MP3, M4A, AAC ya da WAV seç.");
    return null;
  }
  if ((a.size ?? 0) > MAX_BYTES) {
    Alert.alert("Ses dosyası çok büyük", "En fazla 10 MB olabilir; kısaltıp tekrar dene.");
    return null;
  }
  const ms = (await readDuration(a.uri)) ?? maxMs;
  return { uri: a.uri, ms: Math.max(300, Math.min(ms, maxMs)), rate: 1 };
}
