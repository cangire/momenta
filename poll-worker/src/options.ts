/** Bir seçeneğin renkleri. `fillText`: `fill` üstündeki yazı. */
export interface Palette {
  key: string;
  name: string;
  bg: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  fill: string;
  fillText: string;
}

const p = (key: string, name: string, c: string): Palette => {
  const [bg, surface, border, text, muted, accent, fill, fillText] = c.split(" ").map((x) => `#${x}`);
  return { key, name, bg, surface, border, text, muted, accent, fill, fillText };
};

export const NIGHT: Palette[] = [
  p("A", "Bordo ve turuncu", "1A080D 2D131B 472631 FBEFEA CFA5A3 FF7A4F B93C1A FBEFEA"),
  p("B", "Gece mavisi ve kehribar", "0A1422 15263C 26405F EEF3FA 9FB4CE F6B73C F6B73C 0A1422"),
  p("C", "Çam yeşili ve şeftali", "0A1A15 143028 24493E ECF5F0 9DBDB0 FFAA85 FFAA85 0A1A15"),
  p("D", "Kahve ve bal", "18110B 2C2117 463628 F8F0E6 C9B29A EBA94F EBA94F 18110B"),
  p("E", "Petrol ve pembe", "05191E 0F3039 1F4A55 EAF6F8 96BAC2 FF93AC FF93AC 05191E"),
  p("F", "Kömür ve limon", "131512 242722 3A3F37 F2F4EE AEB4A7 D5EE4E D5EE4E 131512"),
];

export const DAY: Palette[] = [
  p("A", "Nane ve kiremit", "D9E6DC C6D8CB A3BDAD 10322A 3A5A50 9C2F0C F2946B 10322A"),
  p("B", "Buz mavisi ve lacivert", "DEE9F4 C9D9E9 A6BDD4 10253F 3F5873 1F4FA3 1F4FA3 FFFFFF"),
  p("C", "Şeftali ve çam yeşili", "FBE3D6 F3D0BE DDAF99 17362C 5A5348 1C5A46 1C5A46 FFFFFF"),
  p("D", "Bal ve kahve", "F6E3BD EBD29F CFB277 35210F 66502F 7A3E0C 7A3E0C FFFFFF"),
  p("E", "Pembe ve petrol", "FADDE3 F1C8D1 DBA5B1 0C3841 53565F 0E5C6B 0E5C6B FFFFFF"),
  p("F", "Açık gri ve limon", "ECEFEA DCE1D8 BBC3B5 191C17 50574B 3F5200 D5EE4E 191C17"),
];

export type Mode = "gece" | "gunduz";
export const MODES: { id: Mode; title: string; options: Palette[] }[] = [
  { id: "gece", title: "Gece modu", options: NIGHT },
  { id: "gunduz", title: "Gündüz modu", options: DAY },
];
