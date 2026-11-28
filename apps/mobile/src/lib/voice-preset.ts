import { RecordingPresets, type RecordingOptions } from "expo-audio";

/**
 * Seslendirme kaydı ayarı. Hazır HIGH_QUALITY 44,1 kHz ve çift kanal kaydediyor; iPhone mikrofonu 48 kHz tek kanal
 * çalıştığı için dönüşüm sırasında arkada cızırtı / hışırtı oluşabiliyordu. Ses için mikrofonun kendi biçimi: 48 kHz,
 * mono, AAC 96 kbps (konuşma için fazlasıyla yeterli, dosya da küçük).
 */
export const VOICE_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 48000,
  numberOfChannels: 1,
  bitRate: 96000,
};
