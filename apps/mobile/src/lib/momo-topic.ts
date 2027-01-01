import type { MediaType } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MomoMoment } from "@/lib/momo-moment";
import { supabase } from "@/lib/supabase";

/** Çok uzun eserlerde (One Piece gibi) Momo bu kadar bölümde bir konuşur. */
export const LONG_STEP = 250;
const KEY = "momenta.momoWorks";
const MAX_WORKS = 200;
const MAX_SAID = 6;

/** Eser başına bu turda konuşulanlar ("planned", "s2", "n500"…) ve söylenen son cümleler. Yalnızca bu cihazda. */
type Work = { topics: string[]; said: string[] };

/** Konuşmaya değer an: hangi konu, sezon finaliyse hangi sezon ve bu eserde daha önce söylenenler. */
export interface MomoTopic extends MomoMoment {
  topic: string;
  finale?: number;
  said: string[];
}

async function readWorks(): Promise<Map<string, Work>> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  try {
    return new Map(Object.entries(JSON.parse(raw ?? "{}") as Record<string, Work>));
  } catch {
    return new Map();
  }
}

/** En son konuşulan eser sona yazılır, çok eskiler düşer. */
async function writeWork(works: Map<string, Work>, mediaId: string, work: Work) {
  works.delete(mediaId);
  works.set(mediaId, work);
  const kept = Object.fromEntries([...works].slice(-MAX_WORKS));
  await AsyncStorage.setItem(KEY, JSON.stringify(kept)).catch(() => {});
}

/** İlerlemede yalnızca sezon finali ve çok uzun eserde her 250 bölüm; sıradan bölümde null. */
export function milestone(
  m: MomoMoment,
  type: MediaType,
  seasons: number[] | null,
): { topic: string; finale?: number } | null {
  const at = { season: m.season ?? 1, episode: m.episode ?? 0 };
  if (at.episode > 0 && at.episode === seasons?.[at.season - 1]) return { topic: `s${at.season}`, finale: at.season };
  // Kitapta ilerleme sayfayla tutulur: 250 sayfa uzun eser demek değil.
  if (type === "book") return null;
  const total = (p: { season: number; episode: number }) =>
    (seasons ?? []).slice(0, p.season - 1).reduce((sum, n) => sum + n, 0) + p.episode;
  const now = Math.floor(total(at) / LONG_STEP);
  return now > Math.floor(total(m.from ?? { season: 1, episode: 0 }) / LONG_STEP)
    ? { topic: `n${now * LONG_STEP}` }
    : null;
}

/**
 * Momo bu anda konuşsun mu? Ekleme, başlama, bitirme ve her durak eser başına bir kez; bitmiş eser yeniden eklenir ya
 * da başlanırsa (tekrar izleme) baştan konuşabilir.
 */
export async function momoTopic(m: MomoMoment): Promise<MomoTopic | null> {
  let found: { topic: string; finale?: number } | null = { topic: m.kind };
  if (m.kind === "progress") {
    const { data } = await supabase
      .from("media_items")
      .select("type, season_episodes:metadata->season_episodes")
      .eq("id", m.mediaId)
      .maybeSingle();
    const media = data as unknown as { type: MediaType; season_episodes: unknown } | null;
    const seasons = Array.isArray(media?.season_episodes) ? (media.season_episodes as number[]) : null;
    found = media ? milestone(m, media.type, seasons) : null;
  }
  if (!found) return null;
  const works = await readWorks();
  const work = works.get(m.mediaId) ?? { topics: [], said: [] };
  const again = (m.kind === "planned" || m.kind === "in_progress") && work.topics.includes("completed");
  if (again) work.topics = [];
  if (work.topics.includes(found.topic)) return null;
  // Bittiği, o an konuşulmasa da yazılır: tekrar izleme buradan anlaşılır.
  if (again || m.kind === "completed")
    await writeWork(works, m.mediaId, { ...work, topics: m.kind === "completed" ? [...work.topics, "completed"] : [] });
  return { ...m, ...found, said: work.said };
}

/** Söylendi: bu konu bu turda bir daha açılmaz, cümle de tekrar edilmez. */
export async function rememberSaid({ mediaId, topic }: MomoTopic, text: string) {
  const works = await readWorks();
  const { topics, said } = works.get(mediaId) ?? { topics: [], said: [] };
  await writeWork(works, mediaId, {
    topics: [...new Set([...topics, topic])],
    said: [...said.filter((s) => s !== text), text].slice(-MAX_SAID),
  });
}
