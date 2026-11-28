/**
 * Seslendirme temizliği (saf JavaScript, cihazda): WAV (16 bit PCM) oku → yüksek geçiren (uğultu) + alçak geçiren
 * (hışırtı) süzgeç → gürültü kapısı (konuşma yokken arka plan sesini bastır) → seviye eşitleme → WAV yaz.
 * Bağımlılığı yok; bilgisayarda da test edilebilir.
 */

export interface Pcm {
  sampleRate: number;
  /** Mono, -1…1 */
  samples: Float32Array;
}

/** RIFF/WAVE (16 bit PCM, mono ya da stereo) çöz; stereo ise kanallar ortalanır. Biçim uymazsa null. */
export function decodeWav(bytes: Uint8Array): Pcm | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  let format = 0;
  let dataOffset = -1;
  let dataLength = 0;
  let o = 12;
  while (o + 8 <= bytes.length) {
    const id = tag(o);
    const size = view.getUint32(o + 4, true);
    if (id === "fmt ") {
      format = view.getUint16(o + 8, true);
      channels = view.getUint16(o + 10, true);
      sampleRate = view.getUint32(o + 12, true);
      bits = view.getUint16(o + 22, true);
      // WAVE_FORMAT_EXTENSIBLE: asıl biçim alt biçimin ilk 2 baytında.
      if (format === 0xfffe && size >= 26) format = view.getUint16(o + 32, true);
    } else if (id === "data") {
      dataOffset = o + 8;
      dataLength = Math.min(size, bytes.length - dataOffset);
      break;
    }
    o += 8 + size + (size & 1);
  }
  if (format !== 1 || bits !== 16 || dataOffset < 0 || channels < 1) return null;
  const frames = Math.floor(dataLength / (2 * channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += view.getInt16(dataOffset + (i * channels + c) * 2, true);
    samples[i] = sum / channels / 32768;
  }
  return { sampleRate, samples };
}

export function encodeWav({ sampleRate, samples }: Pcm): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const put = (o: number, s: string) => {
    for (let i = 0; i < 4; i++) bytes[o + i] = s.charCodeAt(i);
  };
  put(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return bytes;
}

/** İkinci dereceden süzgeç (RBJ biquad), yerinde. */
function biquad(x: Float32Array, sr: number, type: "highpass" | "lowpass", freq: number, q = Math.SQRT1_2) {
  const w = (2 * Math.PI * freq) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = (type === "lowpass" ? (1 - cos) / 2 : (1 + cos) / 2) / a0;
  const b1 = (type === "lowpass" ? 1 - cos : -(1 + cos)) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    x[i] = y0;
  }
}

/** Konuşmayı temizle. Yeni dizi döner (girdi değişmez). */
export function cleanVoice(input: Pcm): Pcm {
  const sr = input.sampleRate;
  const x = new Float32Array(input.samples);
  if (x.length < sr * 0.2) return { sampleRate: sr, samples: x };

  // 1) Uğultu / el sesi (< 85 Hz) ve hışırtı (> 8,5 kHz; konuşma anlaşılırlığı bunun altında).
  biquad(x, sr, "highpass", 85);
  biquad(x, sr, "highpass", 85);
  biquad(x, sr, "lowpass", Math.min(8500, sr * 0.45));
  biquad(x, sr, "lowpass", Math.min(8500, sr * 0.45));

  // 2) Gürültü kapısı: 10 ms'lik çerçevelerin enerjisi; en sessiz %15'lik dilim arka plan gürültüsü sayılır.
  const frame = Math.round(sr * 0.01);
  const frames = Math.floor(x.length / frame);
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) s += x[i] * x[i];
    rms[f] = Math.sqrt(s / frame);
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const noise = Math.max(sorted[Math.floor(frames * 0.15)] ?? 0, 1e-5);
  const open = Math.max(noise * 3.2, 0.004); // ≈ -48 dBFS altı her durumda sessizlik
  const closedGain = 0.12; // kapalıyken ≈ -18 dB
  // Çerçeve hedef kazancı: konuşma (açık) ya da sessizlik (kapalı); kelime sonları kesilmesin diye 120 ms tutma.
  const target = new Float32Array(frames);
  let hold = 0;
  for (let f = 0; f < frames; f++) {
    if (rms[f] >= open) hold = 12;
    target[f] = hold > 0 ? 1 : closedGain;
    if (hold > 0) hold--;
  }
  // Örnek başına yumuşak geçiş: açılış hızlı (≈5 ms), kapanış yavaş (≈80 ms) — tık sesi olmasın.
  const attack = 1 - Math.exp(-1 / (sr * 0.005));
  const release = 1 - Math.exp(-1 / (sr * 0.08));
  let g = closedGain;
  for (let i = 0; i < x.length; i++) {
    const t = target[Math.min(frames - 1, Math.floor(i / frame))];
    g += (t - g) * (t > g ? attack : release);
    x[i] *= g;
  }

  // 3) Seviye: tepe -1 dBFS'e (en fazla +12 dB yükseltme), 4) baş / son 15 ms yumuşak.
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const gain = peak > 0 ? Math.min(0.89 / peak, 4) : 1;
  const fade = Math.round(sr * 0.015);
  for (let i = 0; i < x.length; i++) {
    let k = gain;
    if (i < fade) k *= i / fade;
    else if (i > x.length - fade) k *= (x.length - i) / fade;
    x[i] *= k;
  }
  return { sampleRate: sr, samples: x };
}
