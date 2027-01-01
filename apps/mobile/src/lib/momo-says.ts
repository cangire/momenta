import type { MediaType } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MomoTopic } from "@/lib/momo-topic";
import { finishVerb } from "@/lib/finish";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Günde en çok bu kadar söz (sunucudaki yapay zekâ hakkı da 5) ve iki söz arasında en az bu kadar süre. */
export const DAILY = 5;
export const GAP_MS = 10 * 60_000;
/** Yapay zekâ bu sürede yetişmezse hazır cümle söylenir. */
export const WAIT_MS = 4000;
const KEY = "momenta.momoSays";

const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Sırası geldiyse hakkı düşer ve günün kaçıncı sözü olduğunu döner (1…5); gelmediyse null. */
export async function takeTurn(now = new Date()): Promise<number | null> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  const [day, count, at] = (raw ?? "").split("|");
  const used = day === dayOf(now) ? Number(count) || 0 : 0;
  const since = now.getTime() - (Number(at) || 0);
  // Saat geri alındıysa (since < 0) bekleme sayılmaz.
  if (used >= DAILY || (since >= 0 && since < GAP_MS)) return null;
  await AsyncStorage.setItem(KEY, `${dayOf(now)}|${used + 1}|${now.getTime()}`).catch(() => {});
  return used + 1;
}

/** İçeriğin adıyla kurulan hazır cümle. Konudan söz etmez: spoiler olmaz, yapay zekâ gerekmez. */
export function momentLine(m: Pick<MomoTopic, "kind" | "episode" | "finale">, type: MediaType, turn: number): TKey {
  const verb = finishVerb(type);
  if (m.kind === "planned") return turn % 2 ? "momo.says.planned2" : "momo.says.planned1";
  if (m.kind === "in_progress") return `momo.says.started.${verb}`;
  if (m.kind === "completed") return `momo.says.finished.${verb}`;
  if (m.finale) return turn % 2 ? "momo.says.season2" : "momo.says.season1";
  // "3. bölüm" yalnızca dizi ve animede doğru; mangada bölüm, novelde cilt, YouTube'da video.
  if (m.episode && (type === "tv" || type === "anime")) return turn % 2 ? "momo.says.episode2" : "momo.says.episode1";
  return `momo.says.going.${verb}`;
}

export interface MomoSaying {
  text: string;
  /** Yapay zekânın yazdığı: yanında bildirme düğmesi çıkar. */
  ai: boolean;
  /** İçeriğin türü; okunamadıysa yok. */
  type?: MediaType;
}

async function askAi(m: MomoTopic): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), WAIT_MS)));
  const ask = supabase.functions
    .invoke<{ line: string | null }>("momo", {
      body: { mediaId: m.mediaId, kind: m.kind, season: m.finale, said: m.said },
    })
    .then(({ data, error }) => (error ? null : (data?.line ?? null)))
    .catch(() => null);
  return Promise.race([ask, late]).finally(() => clearTimeout(timer));
}

/** Bu an için söz: önce yapay zekâ, olmazsa hazır cümle. İçerik okunamazsa null (kedi susar). */
export async function momoSays(m: MomoTopic, turn: number): Promise<MomoSaying | null> {
  const [line, { data }] = await Promise.all([
    askAi(m),
    supabase.from("media_items").select("title:title_l, type").eq("id", m.mediaId).maybeSingle(),
  ]);
  const media = data as unknown as { title: string; type: MediaType } | null;
  if (line) return { text: line, ai: true, type: media?.type };
  if (!media) return null;
  return {
    text: t(momentLine(m, media.type, turn), { title: media.title, n: m.finale ?? m.episode ?? 0 }),
    ai: false,
    type: media.type,
  };
}
