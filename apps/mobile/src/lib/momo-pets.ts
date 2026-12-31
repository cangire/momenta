import type { TKey } from "@/lib/i18n";
import type { MomoMood } from "@/lib/momo";
import type { MomoGesture } from "@/lib/momo-gesture";

/** Sevilince verdiği tepki; hareketi ve süresi lib/momo-gesture.ts (MOVES, LENGTH). */
export interface Pet {
  gesture: MomoGesture;
  line: TKey;
  mood: MomoMood;
  icon: "heart" | "musical-notes" | "sparkles";
}

/** Komşu tepkiler birbirine benzemez; her sözün hareketi kendine uyar. */
export const PETS: Pet[] = [
  { gesture: "nuzzle", line: "momo.pet1", mood: "happy", icon: "heart" },
  { gesture: "cheer", line: "momo.pet6", mood: "happy", icon: "sparkles" },
  { gesture: "purr", line: "momo.pet4", mood: "sleep", icon: "musical-notes" },
  { gesture: "paw", line: "momo.pet5", mood: "happy", icon: "heart" },
  { gesture: "melt", line: "momo.pet2", mood: "sleep", icon: "heart" },
  { gesture: "itch", line: "momo.pet3", mood: "happy", icon: "sparkles" },
];

/** Sıra ekranlar arasında sürer: her açılışta aynı tepkiyle başlamaz, aynısı art arda gelmez. */
let turn = 0;
export const nextPet = (): Pet => PETS[turn++ % PETS.length];
export function resetPets() {
  turn = 0;
}
