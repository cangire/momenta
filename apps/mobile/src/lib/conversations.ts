import type { ChatMessage, RecommendationThread, UserSummary } from "@momenta/shared";

/** Önerideki okunmamış sayısı: mesajlar + henüz açılmamış gelen önerinin kendisi. */
export const unreadOf = (t: RecommendationThread) => t.unread + (t.direction === "received" && !t.recReadAt ? 1 : 0);

/** Önerisiz düz sohbet: kartı yok, yalnızca mesajları görünür. */
export const isPlainChat = (t: RecommendationThread) => !t.media && !t.list;

const lastAt = (t: RecommendationThread) => t.lastMessage?.at ?? t.createdAt;

/**
 * Sohbeti sildikten sonra gelen öneri ya da mesaj var mı (hiç silinmediyse hep görünür). Açılıp hiç yazılmamış düz
 * sohbet listede görünmez.
 */
export const isThreadVisible = (t: RecommendationThread) =>
  t.lastMessage !== null || (!isPlainChat(t) && isAfterClear(t, t.createdAt));

const isAfterClear = (t: RecommendationThread | undefined, at: string) =>
  !t?.clearedAt || Date.parse(at) > Date.parse(t.clearedAt);

/** Silinen mesajın ekranda kalan hali: içerik yok, yalnızca iz. */
export const asDeleted = (m: ChatMessage): ChatMessage => ({
  ...m,
  body: "",
  meme: null,
  gif: null,
  pollId: null,
  post: null,
  deleted: true,
});

/** Şikâyet ettiğin mesaj: içeriği yalnızca sana görünmez. */
export const asReported = (m: ChatMessage): ChatMessage => ({ ...asDeleted(m), deleted: false, reported: true });

/** Bir kişiyle tek sohbet: aranızdaki bütün öneriler, iki yönde. */
export interface Conversation {
  other: UserSummary;
  /** En son hareket olan öneri önce. */
  threads: RecommendationThread[];
  unread: number;
  at: string;
}

/** Önerileri kişiye göre topla; en son hareket olan kişi en üstte. */
export function groupByPerson(threads: RecommendationThread[]): Conversation[] {
  const byPerson = new Map<string, Conversation>();
  for (const t of [...threads].sort((a, b) => lastAt(b).localeCompare(lastAt(a)))) {
    const c = byPerson.get(t.other.id);
    if (c) {
      c.threads.push(t);
      c.unread += unreadOf(t);
    } else {
      byPerson.set(t.other.id, { other: t.other, threads: [t], unread: unreadOf(t), at: lastAt(t) });
    }
  }
  return [...byPerson.values()];
}

export type TimelineItem =
  | { kind: "rec"; key: string; at: string; thread: RecommendationThread }
  | {
      kind: "message";
      key: string;
      at: string;
      message: ChatMessage;
      /**
       * Mesajın yanıtladığı öneri (balonda alıntı çıkar). Üstündeki mesaj da aynı öneriye yazıldıysa yalnızca
       * "Yanıtla" ile seçilmişse; bir mesajı yanıtlıyorsa boş (o mesaj alıntılanır).
       */
      about: RecommendationThread | null;
    };

/** Öneri kartları ve mesajlar tek zaman çizgisinde, eskiden yeniye. Sohbeti silmeden önceki öneri ve mesajlar girmez. */
export function buildTimeline(threads: RecommendationThread[], messages: ChatMessage[]): TimelineItem[] {
  const byId = new Map(threads.map((t) => [t.id, t]));
  const items: TimelineItem[] = [
    ...threads
      .filter((t) => !isPlainChat(t))
      .map((t) => ({ kind: "rec" as const, key: `r:${t.id}`, at: t.createdAt, thread: t })),
    ...messages.map((m) => ({ kind: "message" as const, key: m.id, at: m.createdAt, message: m, about: null })),
  ]
    .filter((x) => isAfterClear(threads[0], x.at))
    .sort((a, b) => a.at.localeCompare(b.at));

  let topic: string | null = null;
  return items.map((item) => {
    const id = item.kind === "rec" ? item.thread.id : item.message.recommendationId;
    const changed = id !== topic;
    // Kartın hemen altındaki mesaj da alıntılar: "Yanıtla"ya basan neyi yanıtladığını görsün.
    topic = item.kind === "rec" ? null : id;
    const about = byId.get(id);
    if (item.kind !== "message" || !about || isPlainChat(about) || item.message.replyTo) return item;
    return changed || item.message.repliesRec ? { ...item, about } : item;
  });
}

/** Sohbetin şu anki konusu: yeni mesaj bu önerinin altına yazılır. */
export function currentTopic(timeline: TimelineItem[]): string | null {
  const last = timeline[timeline.length - 1];
  if (!last) return null;
  return last.kind === "rec" ? last.thread.id : last.message.recommendationId;
}

/** Yüklenen mesajlara, yükleme sürerken canlı gelenleri ekle (tekrarsız, eskiden yeniye). */
export function mergeMessages(loaded: ChatMessage[], live: ChatMessage[]): ChatMessage[] {
  const seen = new Set(loaded.map((m) => m.id));
  return [...loaded, ...live.filter((m) => !seen.has(m.id))].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
