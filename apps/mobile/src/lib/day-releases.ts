import type { MediaType } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getLocale, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export interface DayRelease {
  id: string;
  type: MediaType;
  title: string;
  posterUrl: string | null;
  date: string; // YYYY-MM-DD
  label: "theater" | "digital" | "series" | "season" | "release" | "episode" | "finale" | "new";
  /** Yeni bölüm ve finalde. */
  episode?: number;
  season?: number;
  /** Yeni videonun adı. */
  detail?: string;
}

export interface DayReleases {
  day: DayRelease[];
  /** Önceki 6 günde çıkanlar (gelecek günlerde boş). */
  week: DayRelease[];
}

/** Süzgeçte görünen türler, bu sırayla. */
export const RELEASE_TYPES = ["movie", "tv", "anime", "game", "podcast", "youtube"] as const;
export type ReleaseType = (typeof RELEASE_TYPES)[number];

const LIMIT = 10;
/** Türler sırayla birer birer: "Tümü"nde ilk bakışta tek tür listeyi kaplamasın. */
function mixTypes(list: DayRelease[]): DayRelease[] {
  const byType = RELEASE_TYPES.map((type) => list.filter((r) => r.type === type));
  const out: DayRelease[] = [];
  for (let i = 0; byType.some((l) => i < l.length); i++) for (const l of byType) if (i < l.length) out.push(l[i]);
  return out;
}

/** Yalnızca o gün ya da o günle birlikte önceki 6 gün. */
export type ReleaseRange = "day" | "week";

/**
 * Seçilen aralık ve türde (null: hepsi, türler karışık) en bilinen 10 kayıt. Tek türde hafta yeniden eskiye dizilir.
 */
export function pickReleases(
  data: DayReleases,
  range: ReleaseRange,
  type: ReleaseType | null,
  skip: (r: DayRelease) => boolean,
): DayRelease[] {
  const list = range === "day" ? data.day : [...data.day, ...data.week];
  const kept = list.filter((r) => (!type || r.type === type) && !skip(r));
  const top = (type ? kept : mixTypes(kept)).slice(0, LIMIT);
  return type && range === "week" ? top.sort((a, b) => b.date.localeCompare(a.date)) : top;
}

const RANGE_KEY = "calendar.releaseRange";

/** "Son 7 gün"ü seçen, takvimi yeniden açınca da onu görür. */
export async function savedRange(): Promise<ReleaseRange | null> {
  return (await AsyncStorage.getItem(RANGE_KEY)) === "week" ? "week" : null;
}

export async function saveRange(range: ReleaseRange): Promise<void> {
  if (range === "week") await AsyncStorage.setItem(RANGE_KEY, range);
  else await AsyncStorage.removeItem(RANGE_KEY);
}

/** Günler arasında gezinirken aynı gün yeniden istenmesin (ekran açık kaldıkça, 30 dk). */
const cache = new Map<string, { at: number; data: DayReleases }>();
const KEEP_MS = 30 * 60_000;

/** O gün gelen bilinen filmler, bölümler, oyunlar, podcast ve videolar. */
export async function getDayReleases(date: string): Promise<DayReleases> {
  const key = `${getLocale()}:${date}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.data;
  const { data, error } = await supabase.functions.invoke<DayReleases>("day-releases", { body: { date } });
  if (error || !data) throw error ?? new Error("day-releases: boş yanıt");
  cache.set(key, { at: Date.now(), data });
  return data;
}

export function clearDayReleases() {
  cache.clear();
}

/** Bunlardan hangileri zaten kütüphanemde. */
export async function inMyLibrary(userId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data, error } = await supabase
    .from("user_library")
    .select("media_id")
    .eq("user_id", userId)
    .in("media_id", ids);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.media_id as string));
}

/** "Sinemada" ile "Dijitalde" ayrı yazılır: vizyondaki film evde izlenemez. */
export function releaseLabel(r: DayRelease, today: string): string {
  if (r.label === "theater") return t("calendar.inTheaters");
  if (r.label === "digital") return t("calendar.digital");
  if (r.label === "series") return t(r.type === "anime" ? "calendar.newAnime" : "calendar.newSeries");
  if (r.label === "episode" || r.label === "finale") {
    const n = r.episode ?? 0;
    const episode = r.season ? t("calendar.seasonEpisodeOut", { s: r.season, n }) : t("calendar.episodeOut", { n });
    return r.label === "finale" ? `${t("calendar.finaleOut")} · ${episode}` : episode;
  }
  if (r.label === "new") return t(r.type === "youtube" ? "calendar.newVideo" : "calendar.newEpisode");
  if (r.label === "season") return t("calendar.newSeason");
  return outLabel(r.date, today);
}

const outLabel = (date: string, today: string) => t(date > today ? "calendar.releases" : "calendar.released");
