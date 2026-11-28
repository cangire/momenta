import { IOSOutputFormat, RecordingPresets, type RecordingOptions } from "expo-audio";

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
  // iPhone: sıkıştırılmamış WAV; paylaşmadan önce cihazda temizlenir (voice-clean.ts).
  ios: {
    ...RecordingPresets.HIGH_QUALITY.ios,
    extension: ".wav",
    outputFormat: IOSOutputFormat.LINEARPCM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};
