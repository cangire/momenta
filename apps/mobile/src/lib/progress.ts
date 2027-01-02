import { hasReadProgress, type LibraryItem, type MediaType } from "@momenta/shared";

import { t } from "@/lib/i18n";

interface Place {
  season: number;
  episode: number;
}

/** `p` yayınlanmış mı? Bilgi yoksa yayınlanmış sayılır. */
export const hasAired = (p: Place, last: Place | null | undefined): boolean =>
  !last || p.season < last.season || (p.season === last.season && p.episode <= last.episode);

/** Kütüphane kartında ilerleme takibi için gereken bilgiler (media_items.metadata'dan). */
export interface ProgressInfo {
  /** Dizi / anime: sezon başına bölüm sayısı. */
  seasonEpisodes: number[] | null;
  /** Yayınlanan son bölüm: dizi, son bölümü yayınlanmadan bitmiş sayılmaz. */
  lastAired?: Place | null;
  /** Manga bölüm, novel cilt, çizgi roman sayı, YouTube oynatma listesinde video sayısı. */
  readTotal: number | null;
  /** Seri sürüyor: toplam eski olabilir, sona gelince otomatik "bitti" yapılmaz. */
  ongoing: boolean;
  videoSeries: boolean;
}

/** Bu tür kütüphane kartında artırılıp azaltılabilir mi? */
export function isSteppable(type: MediaType, info: ProgressInfo | null | undefined): boolean {
  // Podcast: bölüm bölüm dinlenir; toplam sürekli değiştiği için sınırsız ilerler, sonunda "bitti" yapılmaz.
  return (
    type === "tv" ||
    type === "anime" ||
    type === "podcast" ||
    hasReadProgress(type) ||
    (type === "youtube" && !!info?.videoSeries)
  );
}

/** Sezonlar (okuma serisinde toplam bilinip bitmişse tek "sezon"). */
function seasonsOf(type: MediaType, info: ProgressInfo | null | undefined): number[] | null {
  const read = type !== "tv" && type !== "anime";
  if (read) return info?.readTotal && !info.ongoing ? [info.readTotal] : null;
  return info?.seasonEpisodes?.length ? info.seasonEpisodes : null;
}

/**
 * Ekranda gösterilecek yer: sezonun son bölümü izlendiyse sonraki sezonun başı (bölüm 0: ilk bölüm sırada). Son
 * sezonda ya da sonraki sezon yayınlanmadıysa yer değişmez. Yalnızca gösterim içindir, kayda yazılmaz.
 */
export function rollSeason(seasons: number[] | null | undefined, last: Place | null | undefined, at: Place): Place {
  const count = seasons?.[at.season - 1];
  const start = { season: at.season + 1, episode: 1 };
  return count && at.episode >= count && seasons![at.season] && hasAired(start, last) ? { ...start, episode: 0 } : at;
}

/**
 * Bir ileri / bir geri: sezon sonunda sonraki sezona geçer, sezon başında öncekinin son bölümüne döner.
 * Son sezonun son bölümüne gelince, bölüm yayınlandıysa `done` (içerik bitti) döner. Başlangıçtan geri gidilmez (null).
 */
export function stepProgress(
  type: MediaType,
  info: ProgressInfo | null | undefined,
  cur: { season: number; episode: number },
  dir: 1 | -1,
): { season: number; episode: number; done: boolean } | null {
  const seasons = seasonsOf(type, info);
  const inSeason = seasons ? (seasons[cur.season - 1] ?? null) : null;
  if (dir === 1) {
    if (seasons && cur.season >= seasons.length && cur.episode >= (inSeason ?? Infinity)) return null;
    const next =
      inSeason !== null && cur.episode >= inSeason && cur.season < seasons!.length
        ? { season: cur.season + 1, episode: 1 }
        : { season: cur.season, episode: cur.episode + 1 };
    const done =
      !!seasons &&
      next.season === seasons.length &&
      next.episode >= (seasons[next.season - 1] ?? Infinity) &&
      hasAired(next, info?.lastAired);
    return { ...next, done };
  }
  if (cur.episode > 1) return { season: cur.season, episode: cur.episode - 1, done: false };
  if (cur.season > 1) {
    const prev = seasons?.[cur.season - 2];
    // Önceki sezonun bölüm sayısı bilinmiyorsa sezon içinde 0'a iner.
    return prev ? { season: cur.season - 1, episode: prev, done: false } : { ...cur, episode: 0, done: false };
  }
  if (cur.episode === 1) return { season: 1, episode: 0, done: false };
  return null;
}

/** `a`, `b`den önceki bir bölüm mü? */
export const isBefore = (a: Place, b: Place): boolean =>
  a.season < b.season || (a.season === b.season && a.episode < b.episode);

/** "1. sezonu bitirdim" gösterilsin mi: sonraki sezon yayında. Tek bölüm kaldıysa "Sonraki bölümü izledim" aynı işi yapar. */
export function canFinishSeason(seasons: number[] | null, last: Place | null | undefined, at: Place): boolean {
  const count = seasons?.[at.season - 1];
  if (!count || at.episode + 1 >= count) return false;
  return rollSeason(seasons, last, { season: at.season, episode: count }).season > at.season;
}

/** Dizinin yüzde kaçı izlendi; sezonlar bilinmiyorsa null. */
export function percentOf(seasons: number[] | null, at: Place): number | null {
  if (!seasons) return null;
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return Math.min(100, Math.round(((sum(seasons.slice(0, at.season - 1)) + at.episode) / sum(seasons)) * 100));
}

/** Aynı sezonda en az bu kadar bölüm geri gitmek düzeltme mi yeniden izleme mi belli değil: sorulur. */
const FAR_BACK = 5;

/** Önceki bir sezona ya da çok geriye mi gidiliyor? */
export const isFarBack = (to: Place, from: Place): boolean =>
  to.season < from.season || (to.season === from.season && from.episode - to.episode >= FAR_BACK);

/** `p` dizinin son bölümü ve yayınlanmış mı: oraya gelen bitirmiş olur. */
export const isLastEpisode = (seasons: number[] | null | undefined, last: Place | null | undefined, p: Place) =>
  !!seasons && p.season === seasons.length && p.episode >= (seasons[p.season - 1] ?? Infinity) && hasAired(p, last);

/** "Bitirdim" deyince ilerlemenin geçeceği yer: yayınlanan son bölüm. Bilinmiyorsa (film, süren manga…) null. */
export function finishPlace(type: MediaType, info: ProgressInfo | null | undefined): Place | null {
  const seasons = seasonsOf(type, info);
  const last = type === "tv" || type === "anime" ? info?.lastAired : null;
  const count = seasons?.[seasons.length - 1];
  const end = count ? { season: seasons!.length, episode: count } : null;
  return end && hasAired(end, last) ? end : last ? { season: last.season, episode: last.episode } : null;
}

/**
 * Bitirilmiş dizide gösterilecek yer. Eskiden "Bitirdim" ilerlemeyi yerinde bırakıyordu: sezon ortasında (ya da başta)
 * kalan kayıt sonda gösterilir. Sezon sonunda duran kayda dokunulmaz: sonradan yeni sezon gelmiştir.
 */
export function finishedAt(cur: Place, end: Place | null, seasons: number[] | null | undefined): Place {
  if (!end || !isBefore(cur, end)) return cur;
  const count = seasons?.[cur.season - 1];
  return cur.episode > 0 && count && cur.episode >= count ? cur : end;
}

/** Kısa ilerleme etiketi: "S2 · B5", "Böl. 120", "Cilt 3", "#12", "Video 4". */
export function progressLabel(type: MediaType, info: ProgressInfo | null | undefined, p: LibraryItem["progress"]) {
  const { season, episode } = rollSeason(
    type === "tv" || type === "anime" ? info?.seasonEpisodes : null,
    info?.lastAired,
    { season: p?.season ?? 1, episode: p?.episode ?? 0 },
  );
  if (type === "tv" || type === "anime") {
    if (episode === 0) return season > 1 ? t("libraryPoster.seasonNext", { n: season }) : t("libraryPoster.notStarted");
    const multi = (info?.seasonEpisodes?.length ?? 0) > 1 || season > 1;
    return multi ? t("libraryPoster.progress", { season, episode }) : t("libraryPoster.episode", { n: episode });
  }
  if (episode === 0) return t("libraryPoster.notStarted");
  // Toplam yazılmaz: katalogdaki sayı kullanıcının baskısı olmayabilir.
  if (type === "book") return t("libraryPoster.page", { n: episode });
  if (type === "podcast") return t("libraryPoster.episode", { n: episode });
  const key = type === "novel" ? "volume" : type === "comic" ? "issue" : type === "youtube" ? "video" : "chapter";
  const total = info?.readTotal ? `/${info.readTotal}` : "";
  return `${t(`libraryPoster.${key}`, { n: episode })}${total}`;
}

/**
 * "Güncele gel" düğmesinin götüreceği bölüm: yayınlanan son bölüm, kişi gerisindeyse. Bir bölüm gerideyse "Sonraki bölümü
 * izledim" aynı işi yapar: null. `all`: dizinin son bölümü (düğme "Hepsini izledim" yazar).
 */
export function catchUpTarget(
  seasons: number[] | null | undefined,
  aired: { season: number; episode: number } | null | undefined,
  cur: { season: number; episode: number },
): { season: number; episode: number; all: boolean } | null {
  if (!aired || (seasons?.length && aired.season > seasons.length)) return null;
  if (cur.season > aired.season || (cur.season === aired.season && cur.episode + 1 >= aired.episode)) return null;
  const inSeason = seasons?.[cur.season - 1];
  if (cur.season + 1 === aired.season && aired.episode === 1 && inSeason && cur.episode >= inSeason) return null;
  return {
    ...aired,
    all: !!seasons?.length && aired.season === seasons.length && aired.episode >= seasons[aired.season - 1],
  };
}

/** Bu kadardan çok bölüm biriktirene yeni bölüm bildirimi gitmez (sunucudaki episode-notice.ts MAX_MISSED ile aynı). */
const MAX_MISSED = 3;

/** Yeni bölüm bildirimi, kişi geride olduğu için gelmiyor mu? Sayfada nedeni yazılır. */
export function noticesPaused(
  seasons: number[] | null | undefined,
  aired: { season: number; episode: number } | null | undefined,
  cur: { season: number; episode: number },
): boolean {
  if (!aired || cur.season > aired.season) return false;
  let behind = aired.episode - cur.episode;
  for (let s = cur.season; s < aired.season; s++) {
    const count = seasons?.[s - 1];
    // Bölüm sayısı bilinmiyorsa: hemen önceki sezondaki bitirmiş sayılır, daha gerideki geride.
    if (!count) return cur.season < aired.season - 1 || aired.episode > MAX_MISSED;
    behind += count;
  }
  return behind > MAX_MISSED;
}

/** Bu kadar gündür bölümü çıkmayan podcast bitmiş sayılır. */
const PODCAST_QUIET_DAYS = 60;

/** Podcast hâlâ yayında mı (son bölümü yeni mi)? O zaman "Dinledim" yerine "Bıraktım" gösterilir. */
export function isPodcastActive(dates: (string | null | undefined)[], now = Date.now()): boolean {
  return dates.some((d) => !!d && now - Date.parse(d) < PODCAST_QUIET_DAYS * 86400_000);
}

/**
 * Sezonu sürüyor mu (yayınlanmamış bölümü var)? O zaman "İzledim" yerine "Bıraktım" gösterilir. Sezon arasında ve bitmiş
 * dizide false: çıkan her şeyi izleyen "İzledim" diyebilir. Toplam bölümü bilinmeyen anime sürüyor sayılır.
 */
export function isAiring(
  seasons: number[] | null | undefined,
  lastAired: { season: number; episode: number } | null | undefined,
): boolean {
  if (!lastAired) return false;
  if (!seasons?.length) return true;
  const count = seasons[lastAired.season - 1];
  return !!count && lastAired.episode < count;
}
