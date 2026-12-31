import type { TKey } from "@/lib/i18n";
import type { CatMood } from "@/lib/momo";
import type { MomoGesture } from "@/lib/momo-gesture";
import { shuffled } from "@/lib/shuffled";

/** Sevilince verdiği tepki; hareketi ve süresi lib/momo-gesture.ts (MOVES, LENGTH). */
export interface Pet {
  gesture: MomoGesture;
  line: TKey;
  mood: CatMood;
  icon: "heart" | "musical-notes" | "sparkles" | "cloud" | "flash" | "moon";
}

/** Her sözün hareketi kendine uyar. */
export const PETS: Pet[] = [
  { gesture: "nuzzle", line: "momo.pet1", mood: "happy", icon: "heart" },
  { gesture: "cheer", line: "momo.pet6", mood: "happy", icon: "sparkles" },
  { gesture: "purr", line: "momo.pet4", mood: "sleep", icon: "musical-notes" },
  { gesture: "paw", line: "momo.pet5", mood: "happy", icon: "heart" },
  { gesture: "melt", line: "momo.pet2", mood: "sleep", icon: "heart" },
  { gesture: "itch", line: "momo.pet3", mood: "happy", icon: "sparkles" },
];

/** Bıkınca: önce surat asıp başını çevirir, üstüne gidilirse pati atar ya da tıslar. */
export const CROSS: Pet[] = [
  { gesture: "sulk", line: "momo.cross1", mood: "cross", icon: "cloud" },
  { gesture: "swat", line: "momo.cross2", mood: "cross", icon: "flash" },
  { gesture: "hiss", line: "momo.cross3", mood: "cross", icon: "flash" },
];
/** Gece uykusundan uyandırılınca. */
export const WOKEN: Pet[] = [
  { gesture: "sulk", line: "momo.woken1", mood: "cross", icon: "cloud" },
  { gesture: "hiss", line: "momo.woken2", mood: "cross", icon: "flash" },
  { gesture: "swat", line: "momo.woken3", mood: "cross", icon: "flash" },
];
/** Rahat bırakılınca esneyip geri yatar. */
export const BACK_TO_BED: Pet = { gesture: "yawn", line: "momo.toBed", mood: "sleep", icon: "moon" };
export const wake = shuffled(WOKEN);
/** Bu kadar rahat bırakılınca siniri geçer, sayaç sıfırlanır. */
export const CALM_MS = 6000;
/** Art arda kaç kez sevilince bıkacağı: her seferinde bu aralıktan. */
export const PATIENCE = { least: 6, most: 9 };

let love = shuffled(PETS);
let anger = shuffled(CROSS);
let strokes = 0;
let limit = 0;
let last = -Infinity;

/** Sevildikçe karışık sırayla tepki verir; ara vermeden üstüne gidilirse kızar, kendi hâline kalana dek kızgın durur. */
export function nextPet(now = Date.now()): Pet {
  if (now - last >= CALM_MS) {
    strokes = 0;
    limit = PATIENCE.least + Math.floor(Math.random() * (PATIENCE.most - PATIENCE.least + 1));
  }
  last = now;
  strokes++;
  if (strokes <= limit) return love();
  if (strokes > limit + 1) return anger();
  anger = shuffled(CROSS, CROSS[0]);
  return CROSS[0];
}
export function resetPets() {
  love = shuffled(PETS);
  last = -Infinity;
}
