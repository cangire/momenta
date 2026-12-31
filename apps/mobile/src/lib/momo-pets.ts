import type { TKey } from "@/lib/i18n";
import type { MomoMood } from "@/lib/momo";
import type { MomoGesture, Track } from "@/lib/momo-gesture";

/** Sevilince verdiği tepki. Yollar 0 → 1; uzaklıklar kedinin boyuna oran, eğim derece. */
export interface Pet {
  line: TKey;
  mood: MomoMood;
  icon: "heart" | "musical-notes" | "sparkles";
  ms: number;
  lean?: Track;
  x?: Track;
  y?: Track;
  squash?: Track;
  gesture?: MomoGesture;
}

/** Hafif titreme: mırlarken ve kulağı kaşınırken. */
const shiver = (from: number, to: number, times: number, size: number): Track => {
  const at = Array.from({ length: times }, (_, i) => from + ((to - from) * i) / (times - 1));
  return [
    [0, ...at, 1],
    [0, ...at.map((_, i) => (i === 0 || i === times - 1 ? 0 : i % 2 ? size : -size)), 0],
  ];
};

/** Komşu tepkiler birbirine benzemez; her sözün hareketi kendine uyar. */
export const PETS: Pet[] = [
  // Avuca doğru ezilip kalkar, başını sürter gibi iki yana yatar.
  {
    line: "momo.pet1",
    mood: "happy",
    icon: "heart",
    ms: 1500,
    lean: [
      [0, 0.2, 0.45, 0.7, 0.9, 1],
      [0, -7, 7, -5, 0, 0],
    ],
    squash: [
      [0, 0.1, 0.26, 0.4, 1],
      [1, 0.9, 1.04, 1, 1],
    ],
  },
  // Çömelip yükseğe, sonra bir kez daha alçağa zıplar.
  {
    line: "momo.pet6",
    mood: "happy",
    icon: "sparkles",
    ms: 1500,
    y: [
      [0, 0.12, 0.32, 0.52, 0.6, 0.72, 0.84, 1],
      [0, 0, -0.3, 0, 0, -0.12, 0, 0],
    ],
    squash: [
      [0, 0.12, 0.24, 0.48, 0.56, 0.68, 0.84, 0.9, 1],
      [1, 0.84, 1.08, 1.04, 0.86, 1.04, 1, 0.95, 1],
    ],
  },
  // Gözlerini kapatır, derin derin soluklanıp mırlar.
  {
    line: "momo.pet4",
    mood: "sleep",
    icon: "musical-notes",
    ms: 2600,
    x: shiver(0.08, 0.92, 33, 0.006),
    squash: [
      [0, 0.25, 0.5, 0.75, 1],
      [1, 1.04, 0.98, 1.04, 1],
    ],
  },
  { line: "momo.pet5", mood: "happy", icon: "heart", ms: 2600, gesture: "paw" },
  // Sevilen yana iyice yaslanır, orada kalır.
  {
    line: "momo.pet2",
    mood: "sleep",
    icon: "heart",
    ms: 2400,
    lean: [
      [0, 0.22, 0.4, 0.55, 0.72, 1],
      [0, 13, 10, 14, 12, 0],
    ],
    squash: [
      [0, 0.22, 0.72, 1],
      [1, 0.94, 0.94, 1],
    ],
  },
  // Kulağı kaşınıyormuş gibi başını uzatıp hızlı hızlı titrer.
  {
    line: "momo.pet3",
    mood: "happy",
    icon: "sparkles",
    ms: 2000,
    x: shiver(0.2, 0.75, 15, 0.014),
    lean: [
      [0, 0.18, 0.78, 1],
      [0, -11, -11, 0],
    ],
  },
];

/** Sıra ekranlar arasında sürer: her açılışta aynı tepkiyle başlamaz, aynısı art arda gelmez. */
let turn = 0;
export const nextPet = (): Pet => PETS[turn++ % PETS.length];
export function resetPets() {
  turn = 0;
}
