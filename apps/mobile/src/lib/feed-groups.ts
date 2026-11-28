import type { FeedItem, LibraryStatus, MediaType } from "@momenta/shared";

/**
 * Akış öğelerini okunaklı hale getirir:
 * - Aynı kişinin art arda, aynı durumla yaptığı kütüphane hareketleri (ör. 4 film "izledim")
 *   6 saat içindeyse tek kartta toplanır.
 * - Yorumlar her zaman tek başına kart.
 * - Kartlar güne göre bölümlenir: Bugün, Dün, Bu hafta, sonra tarih.
 */

export type FeedGroup =
  | { kind: "review"; key: string; item: FeedItem }
  | { kind: "list"; key: string; item: FeedItem }
  | { kind: "meme"; key: string; item: FeedItem }
  | { kind: "creation"; key: string; item: FeedItem }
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
  const groups: FeedGroup[] = [];
  for (const item of items) {
    if (item.kind === "review") {
      groups.push({ kind: "review", key: `r-${item.user.id}-${item.media.id}-${item.at}`, item });
      continue;
    }
    if (item.kind === "creation") {
      groups.push({ kind: "creation", key: `cr-${item.creation?.id ?? item.at}`, item });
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
      last?.kind === "library" &&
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
  if (diffDays <= 0) return "Bugün";
  if (diffDays === 1) return "Dün";
  if (diffDays < 7) return "Bu hafta";
  return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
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

const NOUN: Record<MediaType, string> = {
  movie: "film",
  tv: "dizi",
  anime: "anime",
  game: "oyun",
  book: "kitap",
  article: "makale",
  music: "albüm/şarkı",
  podcast: "podcast",
};

// Türkçe ünlü uyumu el ile: izledi / oynadı / okudu, izlemeye / oynamaya / okumaya.
const PAST: Record<"watch" | "play" | "read" | "listen" | "finish", string> = {
  listen: "dinledi",
  watch: "izledi",
  play: "oynadı",
  read: "okudu",
  finish: "bitirdi",
};
const STARTED: Record<"watch" | "play" | "read" | "listen" | "finish", string> = {
  listen: "dinlemeye başladı",
  watch: "izlemeye başladı",
  play: "oynamaya başladı",
  read: "okumaya başladı",
  finish: "başladı",
};

const verbOf = (t: MediaType): "watch" | "play" | "read" | "listen" =>
  t === "game"
    ? "play"
    : t === "book" || t === "article"
      ? "read"
      : t === "music" || t === "podcast"
        ? "listen"
        : "watch";

/** "3 film izledi", "okumaya başladı" gibi doğal cümle. */
export function libraryActionText(items: FeedItem[], status: LibraryStatus): string {
  const types = [...new Set(items.map((i) => i.media.type))];
  const count = items.length;
  const what = types.length === 1 ? NOUN[types[0]] : "içerik";
  const verb = types.length === 1 ? verbOf(types[0]) : "finish";
  const prefix = count > 1 ? `${count} ${what} ` : "";
  switch (status) {
    case "completed":
      return prefix + PAST[verb];
    case "in_progress":
      return prefix + STARTED[verb];
    case "planned":
      return count > 1 ? `${prefix}listesine ekledi` : "listesine ekledi";
    case "dropped":
      return prefix + "bıraktı";
  }
}
