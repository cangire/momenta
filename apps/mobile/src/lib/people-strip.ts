/** Akışa yerleştirilen "Tanıyabileceğin kişiler" şeridi öğesi. */
export interface PeopleStripItem {
  peopleStrip: true;
  key: string;
}

/** Şerit, az kişiyi takip edene gösterilir (bu sayıdan azsa). */
export const FEW_FOLLOWS = 10;
/** Şerit bu kadar kartdan sonra girer; akış daha kısaysa sona. */
export const STRIP_AFTER = 5;

const STRIP: PeopleStripItem = { peopleStrip: true, key: "people-strip" };

export const isPeopleStripItem = (x: unknown): x is PeopleStripItem =>
  typeof x === "object" && x !== null && "peopleStrip" in x;

/** Düz listeye şeridi bir kez ekler (boş listeye eklemez: boş akışın kendi öneri listesi var). */
export function withPeopleStrip<T>(items: T[], after = STRIP_AFTER): (T | PeopleStripItem)[] {
  if (items.length === 0) return items;
  const at = Math.min(after, items.length);
  return [...items.slice(0, at), STRIP, ...items.slice(at)];
}

/** Güne bölünmüş listeye şeridi bir kez ekler: toplamda `after`. karttan sonra, akış kısaysa son günün sonuna. */
export function sectionsWithPeopleStrip<S extends { data: unknown[] }>(
  sections: S[],
  after = STRIP_AFTER,
): (Omit<S, "data"> & { data: (S["data"][number] | PeopleStripItem)[] })[] {
  let seen = 0;
  let placed = false;
  const out = sections.map((sec) => {
    const data: (S["data"][number] | PeopleStripItem)[] = [];
    for (const item of sec.data) {
      data.push(item);
      seen++;
      if (!placed && seen === after) {
        data.push(STRIP);
        placed = true;
      }
    }
    return { ...sec, data };
  });
  const last = out[out.length - 1];
  if (!placed && last && seen > 0) last.data.push(STRIP);
  return out;
}
