import type { MediaType, SearchResult } from "@momenta/shared";

export type TonightPick = SearchResult & { shelf: string };

/** Kapağı ekranı dolduracak kadar büyük ve dikey olan türler (müzik / podcast kare, kitap kapakları küçük). */
const TYPES = new Set<MediaType>(["movie", "tv", "anime", "game"]);
const PER_SHELF = 6;

/**
 * Ana sayfadaki büyük kart için adaylar: zaten yüklenen vitrin raflarından (ek istek ve yapay zekâ maliyeti yok),
 * raflar sırayla karıştırılarak. Aynı gün aynı sırayla gelir, ertesi gün başka içerikle başlar.
 */
export function tonightPicks(
  shelves: { title: string; items: SearchResult[] }[],
  hidden: ReadonlySet<string>,
  day: Date,
): TonightPick[] {
  const seen = new Set<string>();
  const lanes = shelves
    .map((s) =>
      s.items
        .filter((i) => TYPES.has(i.type) && !!i.posterUrl && !hidden.has(i.type))
        .slice(0, PER_SHELF)
        .map((i) => ({ ...i, shelf: s.title })),
    )
    .filter((l) => l.length > 0);
  const out: TonightPick[] = [];
  for (let i = 0; i < PER_SHELF; i++) {
    for (const lane of lanes) {
      const item = lane[i];
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
  }
  if (out.length === 0) return out;
  const start = Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000) % out.length;
  return [...out.slice(start), ...out.slice(0, start)];
}
