// Yeni bölüm bildirimi kime gider: takvimde herkes görür, bildirim yalnızca güncel takip edene. 1. sezondaki birine
// "2. sezon 9. bölüm" yazmak hem işe yaramaz hem sürprizi bozar.

export interface EpisodeRef {
  /** Anime (AniList) etiketinde sezon yok: null. */
  season: number | null;
  episode: number;
}

export interface WatchEntry {
  status: string;
  progress_season: number | null;
  progress_episode: number | null;
  /** Yeniden izleyenin daha önce geldiği yer: bildirim ona göre gider. */
  kept_season?: number | null;
  kept_episode?: number | null;
}

/** Yeni bölümden önce izlenmemiş en çok bu kadar bölümü olan "güncel" sayılır (birkaç haftayı biriktirenler). İstemcide de var: lib/progress.ts. */
export const MAX_MISSED = 3;

/** Takvim etiketinden (episodes.ts episodeLabel) sezon ve bölüm; bölüm etiketi değilse null. */
export function episodeOf(label: string): EpisodeRef | null {
  let m = label.match(/^(\d+)\. sezon (?:finali \()?(\d+)\. bölüm/);
  if (m) return { season: Number(m[1]), episode: Number(m[2]) };
  m = label.match(/^(\d+)\. sezon başlıyor/);
  if (m) return { season: Number(m[1]), episode: 1 };
  if (label.startsWith("Yayına başlıyor")) return { season: null, episode: 1 };
  m = label.match(/^(?:Final \()?(\d+)\. bölüm/);
  return m ? { season: null, episode: Number(m[1]) } : null;
}

/** Yeni bölümden önce izlenmemiş kaç bölüm var; hesaplanamıyorsa null. */
function missed(entry: WatchEntry, ep: EpisodeRef, seasonEpisodes: number[] | null): number | null {
  const kept = entry.kept_season != null;
  const at = (kept ? entry.kept_episode : entry.progress_episode) ?? 0;
  const season = (kept ? entry.kept_season : entry.progress_season) ?? 1;
  // Sezonsuz numara (anime) yalnızca tek sezon tutulan kayıtla karşılaştırılabilir.
  if (ep.season === null) return season === 1 ? ep.episode - at - 1 : null;
  if (season >= ep.season) return season > ep.season ? 0 : ep.episode - at - 1;
  let between = 0;
  for (let s = season; s < ep.season; s++) {
    const count = seasonEpisodes?.[s - 1];
    // Bölüm sayısı bilinmiyorsa: hemen önceki sezondaysa bitirmiş say, daha gerideyse güncel değil.
    if (!count) return season === ep.season - 1 ? ep.episode - 1 : Infinity;
    between += count;
  }
  return between - at + ep.episode - 1;
}

/** Bu yeni bölüm bu kişiye bildirilsin mi? */
export function wantsEpisode(entry: WatchEntry, label: string, seasonEpisodes: number[] | null): boolean {
  const ep = episodeOf(label);
  if (!ep || entry.status === "completed") return true;
  // Daha başlamamış: yalnızca dizinin ilk bölümü haber olur.
  if (entry.status === "planned") return (ep.season ?? 1) === 1 && ep.episode === 1;
  // Bölüm işaretlemeden izleyen: nerede olduğu bilinmiyor, bildirim gelmeye devam eder.
  if (entry.progress_episode === null) return true;
  const n = missed(entry, ep, seasonEpisodes);
  return n === null || n <= MAX_MISSED;
}
