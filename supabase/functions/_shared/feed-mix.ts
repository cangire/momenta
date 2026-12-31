// Okuma köşesinde tek yayın bir konuyu doldurmasın. Uygulama konu düğmesine basınca o konunun ilk 5 yazısını gösterir;
// bu dosya her konunun ilk 5'inde (yeterince yayın varsa) en az 3 farklı yayın olmasını sağlar.

/** Bir konuda görünmesi istenen en az yayın sayısı. */
const MIN_PUBLISHERS = 3;
/** Bir yayının, sıra başkalarına geçmeden önceki en çok yazısı (5 yazıda 2 + 2 + 1 = 3 yayın). */
const MAX_FIRST = 2;

/** Yeterince yayını olmayan konunun katılacağı konu; sırayla denenir. */
const WIDER: [topic: string, wider: string][] = [
  ["Toplum", "Siyaset"],
  ["Siyaset", "Fikir"],
];

export interface MixItem {
  genres?: string[];
  metadata: Record<string, unknown>;
}

const topicOf = (i: MixItem) => i.genres?.[0] ?? "";
const publisherOf = (i: MixItem) => String(i.metadata.feed_source ?? "");

/** 3'ten az yayını olan konuyu yakın konuya katar. */
export function widenTopics<T extends MixItem>(items: T[]): T[] {
  let out = items;
  for (const [topic, wider] of WIDER) {
    const publishers = new Set(out.filter((i) => topicOf(i) === topic).map(publisherOf));
    if (publishers.size === 0 || publishers.size >= MIN_PUBLISHERS) continue;
    out = out.map((i) => (topicOf(i) === topic ? { ...i, genres: [wider] } : i));
  }
  return out;
}

/** Yayınlar sırayla; her yayının ilk iki yazısından fazlası sona kalır. `firstLang` dilindekiler önce. */
function spread<T extends MixItem>(items: T[], firstLang?: string): T[] {
  const seen = new Map<string, number>();
  const ranked = items.map((item, at) => {
    const nth = seen.get(publisherOf(item)) ?? 0;
    seen.set(publisherOf(item), nth + 1);
    const later = nth >= MAX_FIRST ? 1 : 0;
    const foreign = firstLang && item.metadata.language !== firstLang ? 1 : 0;
    return { item, order: [later, foreign, nth, at] };
  });
  ranked.sort((a, b) => a.order.map((n, i) => n - b.order[i]).find((d) => d !== 0) ?? 0);
  return ranked.map((r) => r.item);
}

/** Konuları genişletir ve her konunun yazılarını yayınlara dağıtır; konuların köşedeki sırası değişmez. */
export function mixCorner<T extends MixItem>(items: T[], firstLang?: string): T[] {
  const wide = widenTopics(items);
  const queues = new Map<string, T[]>();
  for (const topic of new Set(wide.map(topicOf))) {
    queues.set(topic, spread(wide.filter((i) => topicOf(i) === topic), firstLang));
  }
  return wide.map((i) => queues.get(topicOf(i))!.shift()!);
}
