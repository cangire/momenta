import type { MediaType } from "@momenta/shared";

import { invokeCommunity } from "@/lib/community";
import { t, type TKey } from "@/lib/i18n";
import { getLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { supabase } from "@/lib/supabase";

export const POLL_MIN = 2;
export const POLL_MAX = 6;
export const POLL_QUESTION_MAX = 200;
/**
 * Hazır sorular ve seçenek ararken bakılan türler: "Hangisini izleyelim?" sorusunda oyun aranmaz. `words`: kendi
 * sorusunu yazanın konusunu tanımak için; `starts` sözcük başı (Türkçe ekler için), `words` tam sözcük.
 */
export const POLL_TOPICS = [
  {
    ask: "poll.askWatch",
    types: ["movie", "tv", "anime", "youtube"],
    starts: ["izle", "seyre", "film", "dizi", "anime"],
    words: ["watch", "watching", "movie", "movies", "series"],
  },
  {
    ask: "poll.askRead",
    types: ["book", "novel", "manga", "comic", "article"],
    starts: ["oku", "kitap", "kitab", "roman", "manga", "makale"],
    words: ["read", "reading", "book", "books", "novel", "novels", "comic", "comics", "article", "articles"],
  },
  {
    ask: "poll.askPlay",
    types: ["game"],
    starts: ["oyna", "oyun"],
    words: ["play", "playing", "game", "games"],
  },
  {
    ask: "poll.askListen",
    types: ["music", "podcast", "audiobook"],
    starts: ["dinle", "şarki", "müzi", "albüm", "podcast"],
    words: ["listen", "listening", "song", "songs", "album", "albums", "music", "audiobook", "audiobooks"],
  },
] as const satisfies readonly {
  ask: TKey;
  types: readonly MediaType[];
  starts: readonly string[];
  words: readonly string[];
}[];

/** Konu sözcüğüyle aynı başlayan ama ilgisiz olanlar: okul, dinlenmek, romantik. */
const NOT_TOPIC = ["okul", "dinlen", "romant"];

/**
 * Sorunun türleri; hazır soruyu seçmeyip benzerini yazan da ("Bu akşam ne izlesek?") hızlı arasın diye sözcüklere
 * bakılır. Birden çok konu geçerse türler birleşir; konu anlaşılmazsa undefined (bütün türler aranır).
 */
export function pollTypes(question: string): MediaType[] | undefined {
  const words = question
    .replace(/[İIı]/g, "i")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => !NOT_TOPIC.some((x) => w.startsWith(x)));
  const types = POLL_TOPICS.filter((topic) =>
    words.some((w) => topic.starts.some((x) => w.startsWith(x)) || (topic.words as readonly string[]).includes(w)),
  ).flatMap((topic): MediaType[] => [...topic.types]);
  return types.length ? types : undefined;
}

/** Seçilebilen süreler (saat); sunucudaki poll-input.ts ile aynı. */
export const POLL_HOURS = [24, 72, 168] as const;
export type PollHours = (typeof POLL_HOURS)[number];

export interface PollOption {
  id: string;
  type: MediaType;
  title: string;
  posterUrl: string | null;
  year: number | null;
  /** null: henüz oy vermedin, sonuç gizli. */
  votes: number | null;
  /** Oy verenlerin adları; yalnızca sohbette dolu. */
  voters: string[];
}

export interface Poll {
  id: string;
  postId: string | null;
  groupId: string | null;
  userId: string;
  question: string;
  closesAt: string;
  closed: boolean;
  /** Oy verdiğim içerik. */
  mine: string | null;
  revealed: boolean;
  total: number;
  options: PollOption[];
}

/** Anketi bulma yolu: sohbette kendi kimliği, akışta gönderinin kimliği. */
export type PollRef = { pollId: string } | { postId: string };

/** Soru dil denetiminden geçer. Dönen postId akıştaki gönderi (sohbette null). */
export function createPoll(input: {
  question: string;
  mediaIds: string[];
  hours: PollHours;
  groupId: string | null;
  /** Kişi sohbeti: anketin bağlanacağı öneri. */
  recommendationId: string | null;
  followersOnly: boolean;
}): Promise<{ id: string; postId: string | null }> {
  return invokeCommunity({ action: "poll", ...input });
}

/** Oy ver ya da değiştir; `null` oyu geri alır. */
export async function votePoll(pollId: string, mediaId: string | null): Promise<void> {
  const { error } = await supabase.rpc("vote_poll", { p_poll: pollId, p_media: mediaId });
  if (error) throw error;
}

export async function closePoll(pollId: string): Promise<void> {
  const { error } = await supabase.rpc("close_poll", { p_poll: pollId });
  if (error) throw error;
}

/** Sohbetteki anketini sil (akıştaki, gönderisiyle silinir). */
export async function deletePoll(pollId: string): Promise<void> {
  const { error } = await supabase.from("polls").delete().eq("id", pollId);
  if (error) throw error;
}

// Kartlar anketlerini tek tek ister; aynı anda gelenler tek istekte toplanır.
let queue: { ref: PollRef; resolve: (p: Poll | null) => void; reject: (e: unknown) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** Anket; null: gönderide anket yok, silinmiş ya da bakana kapalı. Bağlantı hatasında reddeder. */
export function getPoll(ref: PollRef): Promise<Poll | null> {
  return new Promise((resolve, reject) => {
    queue.push({ ref, resolve, reject });
    timer ??= setTimeout(flush, 40);
  });
}

async function flush() {
  const batch = queue;
  queue = [];
  timer = null;
  // Sunucu bir istekte en çok 200 kimliğe bakar; fazlası sonraki isteğe kalır.
  for (let i = 0; i < batch.length; i += 200) {
    const part = batch.slice(i, i + 200);
    try {
      const { data, error } = await supabase.rpc("poll_cards", {
        p_polls: part.flatMap((b) => ("pollId" in b.ref ? [b.ref.pollId] : [])),
        p_posts: part.flatMap((b) => ("postId" in b.ref ? [b.ref.postId] : [])),
      });
      if (error) throw error;
      const polls = (data as Poll[]) ?? [];
      const byId = new Map(polls.map((p) => [p.id, p]));
      const byPost = new Map(polls.map((p) => [p.postId, p]));
      part.forEach((b) => b.resolve(("pollId" in b.ref ? byId.get(b.ref.pollId) : byPost.get(b.ref.postId)) ?? null));
    } catch (e) {
      part.forEach((b) => b.reject(e));
    }
  }
}

/** Biten anketin kazananı; eşitlikte birden çok, hiç oy yoksa boş. */
export function pollWinners(p: Poll): PollOption[] {
  if (!p.closed) return [];
  const top = Math.max(0, ...p.options.map((o) => o.votes ?? 0));
  return top ? p.options.filter((o) => o.votes === top) : [];
}

export const pollPercent = (p: Poll, o: PollOption) => (p.total ? Math.round(((o.votes ?? 0) / p.total) * 100) : 0);

/** "2 gün kaldı", "5 saat kaldı", "Bitti". */
export function pollTimeLeft(p: Poll): string {
  const left = Date.parse(p.closesAt) - Date.now();
  if (p.closed || left <= 0) return t("poll.closed");
  const hours = Math.ceil(left / 3_600_000);
  if (hours > 24) return t("poll.daysLeft", { count: Math.round(hours / 24) });
  if (hours > 1) return t("poll.hoursLeft", { count: hours });
  return t("poll.minutesLeft", { count: Math.max(1, Math.ceil(left / 60_000)) });
}

/** Kazananı "sonra" listeme ekle. Zaten kütüphanemdeyse durumuna ve puanına dokunmaz, false döner. */
export async function planWinner(userId: string, mediaId: string): Promise<boolean> {
  if (await getLibraryEntry(userId, mediaId)) return false;
  await saveLibraryEntry(userId, mediaId, { status: "planned", rating: null });
  return true;
}
