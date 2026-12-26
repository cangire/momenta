// "O gün çıkanlar" (takvim): tarih hesapları ve seçim kuralları. Ağ ve veritabanı day-releases/index.ts'te.

import { tooOften } from "./episodes.ts";
import { isTrailerTitle } from "./youtube.ts";
import { isLatin, type DatedRelease } from "./tmdb.ts";

/** Önbellekte duran, yanıta giden kayıt. */
export interface DayItem {
  id: string;
  type: string;
  title: string;
  originalTitle: string | null;
  names?: Record<string, unknown>;
  posterUrl: string | null;
  date: string;
  label: DatedRelease["label"];
  episode?: number;
  season?: number;
  detail?: string;
}

const DAY = 86400_000;
export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Haftanın pazartesisi: önbellek hafta hafta tutulur, aynı haftanın günleri tek yüklemeyi paylaşır. */
export function weekStart(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((dow + 6) % 7));
}

/** Geçerli bir gün ve makul aralıkta mı (geçmiş 90, gelecek 365 gün)? */
export function validDay(date: unknown, today: string): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const at = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== date) return false;
  return date >= addDays(today, -90) && date <= addDays(today, 365);
}

const MIN_POPULARITY = 5;
/** AniList kayıtlarında oy sayısı, listesine ekleyenlerin 25'te biri (toAnilistItem). */
const MIN_ANILIST_VOTES = 100;

/** Afişsiz, Latin alfabesinde adı olmayan ve neredeyse hiç bilinmeyenler elenir. */
export function worthShowing(r: DatedRelease): boolean {
  if (!r.item.poster_url || !isLatin(r.item.title)) return false;
  if (r.item.metadata.anilist_id) return Number(r.item.metadata.vote_count ?? 0) >= MIN_ANILIST_VOTES;
  // Oyunlar IGDB sorgusunda, podcastler Apple listesinde zaten bilinirliğe göre seçiliyor.
  return r.item.type === "game" || r.item.type === "podcast" || Number(r.item.metadata.popularity ?? 0) >= MIN_POPULARITY;
}

/** Kaynaklar sırayla birer birer alınır: bir tür (ör. oyun) listenin başını tek başına kaplamasın. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/** Türe göre süzünce de liste dolu olsun: sınır her tür için ayrı. */
const PER_TYPE = 10;

function capPerType(items: DayItem[]): DayItem[] {
  const count = new Map<string, number>();
  return items.filter((i) => {
    const n = (count.get(i.type) ?? 0) + 1;
    count.set(i.type, n);
    return n <= PER_TYPE;
  });
}

/** Seçili gün ve (gelecekte değilse) önceki 6 gün; her türden en bilinenler, bilinirlik sırasıyla. */
export function pickDay(items: DayItem[], date: string, today: string): { day: DayItem[]; week: DayItem[] } {
  const seen = new Set<string>();
  const once = (i: DayItem) => !seen.has(i.id) && !!seen.add(i.id);
  const day = capPerType(items.filter((i) => i.date === date).filter(once));
  if (date > today) return { day, week: [] };
  const from = addDays(date, -6);
  return { day, week: capPerType(items.filter((i) => i.date >= from && i.date < date).filter(once)) };
}

export interface ChannelRow {
  id: string;
  title: string;
  poster_url: string | null;
  metadata: Record<string, unknown>;
}

/** En çok abonesi olan kanallar; aynı kanalın başka dildeki kopyaları ("kurzgesagt_es") alınmaz. */
export function mainChannels(rows: ChannelRow[], limit: number): ChannelRow[] {
  const handles: string[] = [];
  return rows
    .filter((r) => !!r.poster_url && isLatin(r.title) && typeof r.metadata.yt_channel_id === "string")
    .sort((a, b) => Number(b.metadata.vote_count ?? 0) - Number(a.metadata.vote_count ?? 0))
    .filter((r) => {
      const handle = String(r.metadata.handle ?? "").replace(/^@/, "").toLowerCase();
      if (handle && handles.some((h) => handle.includes(h))) return false;
      if (handle.length >= 5) handles.push(handle);
      return true;
    })
    .slice(0, limit);
}

/**
 * Kanalın bu aralıkta yayınladığı videolar (Türkiye günleriyle), günde en yenisi. Kısa videolar ve tanıtımlar sayılmaz; neredeyse her
 * gün video koyan kanal hiç önerilmez.
 */
export function channelDays(
  c: ChannelRow,
  all: { title: string; date: string | null; short?: boolean }[],
  from: string,
  to: string,
): DayItem[] {
  const videos = all.filter((v) => !v.short && !!v.date && !isTrailerTitle(v.title));
  if (tooOften(videos.map((v) => v.date!))) return [];
  const byDay = new Map<string, DayItem>();
  for (const v of [...videos].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    const at = Date.parse(v.date ?? "");
    if (Number.isNaN(at)) continue;
    const date = new Date(at + 3 * 3600_000).toISOString().slice(0, 10);
    if (date < from || date > to || byDay.has(date)) continue;
    byDay.set(date, {
      id: c.id,
      type: "youtube",
      title: c.title,
      originalTitle: null,
      posterUrl: c.poster_url,
      date,
      label: "new",
      detail: v.title.slice(0, 120),
    });
  }
  return [...byDay.values()];
}
