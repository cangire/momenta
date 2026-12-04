import {
  isListenType,
  isPlayType,
  isReadType,
  type FeedItem,
  type LibraryStatus,
  type MediaType,
} from "@momenta/shared";

import { formatDate, t, type TKey } from "@/lib/i18n";

/**
 * Akış öğelerini okunaklı hale getirir:
 * - Aynı kişinin art arda, aynı durumla yaptığı kütüphane hareketleri (ör. 4 film "izledim")
 *   6 saat içindeyse tek kartta toplanır.
 * - Yorumlar tek başına kart; aynı kişinin aynı içeriği bitirme kaydı varsa o kartın içinde gösterilir.
 * - Kartlar güne göre bölümlenir: Bugün, Dün, Bu hafta, sonra tarih.
 */

export type FeedGroup =
  | { kind: "review"; key: string; item: FeedItem }
  | { kind: "list"; key: string; item: FeedItem }
  | { kind: "meme"; key: string; item: FeedItem }
  | { kind: "creation"; key: string; item: FeedItem }
  | { kind: "post"; key: string; item: FeedItem }
  | {
      kind: "library";
      key: string;
      user: FeedItem["user"];
      status: LibraryStatus;
      at: string;
      items: FeedItem[];
    };

const GROUP_WINDOW_MS = 6 * 60 * 60 * 1000;

export function groupFeed(items: FeedItem[]): FeedGroup[] {
  // "İzledi / okudu…" kartında yorum da görünsün: aynı kişinin aynı içeriğe yorumu varsa kütüphane kartına eklenir,
  // ayrı yorum kartı gösterilmez.
  const reviewOf = new Map<string, FeedItem>();
  for (const i of items) if (i.kind === "review" && i.body) reviewOf.set(`${i.user.id}:${i.media.id}`, i);
  const attached = new Set<FeedItem>();
  items = items.map((i) => {
    if (i.kind !== "library" || i.status === "planned") return i;
    const r = reviewOf.get(`${i.user.id}:${i.media.id}`);
    if (!r || attached.has(r)) return i;
    attached.add(r);
    return { ...i, rating: i.rating ?? r.rating, review: { body: r.body!, hasSpoiler: r.hasSpoiler } };
  });
  const groups: FeedGroup[] = [];
  for (const item of items) {
    if (item.kind === "review") {
      if (attached.has(item)) continue;
      groups.push({ kind: "review", key: `r-${item.user.id}-${item.media.id}-${item.at}`, item });
      continue;
    }
    if (item.kind === "creation") {
      groups.push({ kind: "creation", key: `cr-${item.creation?.id ?? item.at}`, item });
      continue;
    }
    if (item.kind === "post") {
      groups.push({ kind: "post", key: `post-${item.post?.id ?? item.at}`, item });
      continue;
    }
    if (item.kind === "meme") {
      groups.push({ kind: "meme", key: `meme-${item.meme?.id ?? item.at}`, item });
      continue;
    }
    if (item.kind === "list") {
      groups.push({ kind: "list", key: `list-${item.list?.id}`, item });
      continue;
    }
    const last = groups[groups.length - 1];
    if (
      // Yorumlu ve yeniden gönderilmiş içerik tek başına kart olur.
      !item.review &&
      !item.reposts &&
      last?.kind === "library" &&
      !last.items.some((x) => x.reposts) &&
      !last.items.some((x) => x.review) &&
      last.user.id === item.user.id &&
      last.status === item.status &&
      Date.parse(last.items[last.items.length - 1].at) - Date.parse(item.at) < GROUP_WINDOW_MS
    ) {
      last.items.push(item);
      continue;
    }
    groups.push({
      kind: "library",
      key: `l-${item.user.id}-${item.media.id}-${item.at}`,
      user: item.user,
      status: item.status!,
      at: item.at,
      items: [item],
    });
  }
  return groups;
}

export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diffDays <= 0) return t("feedGroups.today");
  if (diffDays === 1) return t("feedGroups.yesterday");
  if (diffDays < 7) return t("feedGroups.thisWeek");
  return formatDate(d, { day: "numeric", month: "long" });
}

export function sectionByDay(groups: FeedGroup[]): { title: string; data: FeedGroup[] }[] {
  const sections: { title: string; data: FeedGroup[] }[] = [];
  for (const g of groups) {
    const title = dayLabel(g.kind === "library" ? g.at : g.item.at);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(g);
    else sections.push({ title, data: [g] });
  }
  return sections;
}

export const nounKey: Record<MediaType, TKey> = {
  movie: "feedGroups.noun.movie",
  tv: "feedGroups.noun.tv",
  anime: "feedGroups.noun.anime",
  manga: "feedGroups.noun.manga",
  novel: "feedGroups.noun.novel",
  game: "feedGroups.noun.game",
  book: "feedGroups.noun.book",
  article: "feedGroups.noun.article",
  music: "feedGroups.noun.music",
  podcast: "feedGroups.noun.podcast",
  audiobook: "feedGroups.noun.audiobook",
  comic: "feedGroups.noun.comic",
  youtube: "feedGroups.noun.youtube",
};

type Verb = "watch" | "play" | "read" | "listen" | "finish";

const verbOf = (t: MediaType): Exclude<Verb, "finish"> =>
  isPlayType(t) ? "play" : isReadType(t) ? "read" : isListenType(t) ? "listen" : "watch";

/** "3 film izledi", "okumaya başladı" gibi doğal cümle. */
export function libraryActionText(items: FeedItem[], status: LibraryStatus): string {
  const types = [...new Set(items.map((i) => i.media.type))];
  const count = items.length;
  const what = count > 1 ? t(types.length === 1 ? nounKey[types[0]] : "feedGroups.noun.item", { count }) : "";
  const verb: Verb = types.length === 1 ? verbOf(types[0]) : "finish";
  const many = count > 1 ? "Many" : "";
  switch (status) {
    case "completed":
      return t(`feedGroups.completed.${verb}${many}`, { count, what });
    case "in_progress":
      return t(`feedGroups.started.${verb}${many}`, { count, what });
    case "planned":
      return t(`feedGroups.planned${many}`, { count, what });
    case "dropped":
      return t(`feedGroups.dropped${many}`, { count, what });
  }
}
