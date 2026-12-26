import type { MediaType } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

/** Kullanıcının sevdiğini söylediği tür: katalogdaki (Türkçe) tür adı ve hangi içerik türünde olduğu. */
export interface GenrePick {
  type: MediaType;
  genre: string;
}

export interface GenreChip {
  /** Katalogdaki ad; ekranda genreLabel ile gösterilir. */
  label: string;
  picks: GenrePick[];
}

export type GenreSectionKey = "video" | "anime" | "game" | "book";

const chip = (label: string, map: Partial<Record<MediaType, string[]>>): GenreChip => ({
  label,
  picks: Object.entries(map).flatMap(([type, genres]) => genres.map((genre) => ({ type: type as MediaType, genre }))),
});
/** Film ve dizide aynı adla geçen tür. */
const video = (label: string) => chip(label, { movie: [label], tv: [label] });
/** Anime, manga ve light novel aynı tür adlarını kullanır. */
const anime = (label: string) => chip(label, { anime: [label], manga: [label], novel: [label] });
const game = (label: string) => chip(label, { game: [label] });
const book = (label: string) => chip(label, { book: [label] });

/**
 * İlk girişte dokunulan türler. Dizilerde bazı türler birleşik adla kayıtlı ("Aksiyon & Macera"); tek dokunuş ikisini de
 * seçer. Müzik yok: şarkıların türü katalogda henüz çok az (yeni kaydediliyor).
 */
export const GENRE_SECTIONS: { key: GenreSectionKey; chips: GenreChip[] }[] = [
  {
    key: "video",
    chips: [
      chip("Aksiyon", { movie: ["Aksiyon"], tv: ["Aksiyon & Macera"] }),
      video("Komedi"),
      video("Dram"),
      chip("Bilim Kurgu", { movie: ["Bilim Kurgu"], tv: ["Bilim Kurgu & Fantastik"] }),
      chip("Fantastik", { movie: ["Fantastik"], tv: ["Bilim Kurgu & Fantastik"] }),
      chip("Korku", { movie: ["Korku"] }),
      chip("Gerilim", { movie: ["Gerilim"] }),
      video("Suç"),
      video("Gizem"),
      chip("Romantik", { movie: ["Romantik"] }),
      video("Animasyon"),
      video("Belgesel"),
    ],
  },
  {
    key: "anime",
    chips: [
      "Aksiyon",
      "Macera",
      "Fantastik",
      "Komedi",
      "Dram",
      "Romantik",
      "Doğaüstü",
      "Gündelik Hayat",
      "Bilim Kurgu",
      "Psikolojik",
      "Spor",
    ].map(anime),
  },
  {
    key: "game",
    chips: [
      "Aksiyon",
      "Macera",
      "Rol Yapma",
      "Strateji",
      "Nişancı",
      "Simülasyon",
      "Bulmaca",
      "Spor",
      "Yarış",
      "Dövüş",
      "Platform",
      "Bağımsız",
    ].map(game),
  },
  {
    key: "book",
    chips: [
      "Roman",
      "Polisiye",
      "Fantastik",
      "Bilim Kurgu",
      "Romantik",
      "Tarih",
      "Biyografi",
      "Klasik",
      "Şiir",
      "Mizah",
      "Bilim",
    ].map(book),
  },
];

export const chipId = (section: GenreSectionKey, c: GenreChip) => `${section}:${c.label}`;
const pickKey = (p: GenrePick) => `${p.type}|${p.genre}`;

/** Kapatılan içerik türleri çıkarılır; hiç karşılığı kalmayan etiket ve boş kalan bölüm gösterilmez. */
export function genreSections(hidden: Set<string>) {
  return GENRE_SECTIONS.map((s) => ({
    ...s,
    chips: s.chips
      .map((c) => ({ ...c, picks: c.picks.filter((p) => !hidden.has(p.type)) }))
      .filter((c) => c.picks.length > 0),
  })).filter((s) => s.chips.length > 0);
}

type Sections = ReturnType<typeof genreSections>;

/** Seçili etiketler → kaydedilecek (yinelenmeyen) türler. */
export function picksOf(sections: Sections, selected: Set<string>): GenrePick[] {
  const all = sections.flatMap((s) => s.chips.filter((c) => selected.has(chipId(s.key, c))).flatMap((c) => c.picks));
  return [...new Map(all.map((p) => [pickKey(p), p])).values()];
}

/** Kayıtlı türler → seçili etiketler (bütün karşılıkları kayıtlı olanlar). */
export function selectedOf(sections: Sections, saved: GenrePick[]): Set<string> {
  const keys = new Set(saved.map(pickKey));
  return new Set(
    sections.flatMap((s) =>
      s.chips.filter((c) => c.picks.every((p) => keys.has(pickKey(p)))).map((c) => chipId(s.key, c)),
    ),
  );
}

export async function getMyGenres(userId: string): Promise<GenrePick[]> {
  const { data, error } = await supabase.from("user_genres").select("type, genre").eq("user_id", userId);
  if (error) throw error;
  return (data ?? []) as GenrePick[];
}

/** Bütün seçimi değiştirir (listede olmayan eski türler silinir). */
export async function saveMyGenres(picks: GenrePick[]) {
  const { error } = await supabase.rpc("set_my_genres", { p_genres: picks });
  if (error) throw error;
}
