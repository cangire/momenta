import type { MediaType } from "@momenta/shared";

import { t } from "@/lib/i18n";
import { repeatTitleOf } from "@/lib/repeat-titles";
import { supabase } from "@/lib/supabase";

/** Aynı içeriği kaçıncı kez bitirince yeni rozet açılır. */
export const REPEAT_STEPS = [2, 3, 5, 10] as const;
const LEVEL_EMOJI = ["🔁", "🤝", "🧠", "🏠"] as const;

export interface Repeat {
  media_id: string;
  type: MediaType;
  /** Görünen ad (kişinin dilinde). */
  title: string;
  /** Kayıtlı ve özgün ad: özel rozet bunlarla bulunur. */
  names: string[];
  year: number | null;
  times: number;
}

export interface RepeatBadge {
  /** "again:<içerik>:5" */
  id: string;
  mediaId: string;
  /** 0-3 */
  level: 0 | 1 | 2 | 3;
  emoji: string;
  name: string;
  title: string;
  /** "Friends · 5. kez" */
  detail: string;
  times: number;
  earned: true;
}

/** Kişinin birden çok kez bitirdikleri, en çoktan aza; okunamazsa boş (bölüm gösterilmez). */
export async function getRepeats(userId: string): Promise<Repeat[]> {
  const { data, error } = await supabase.rpc("repeats_of", { p_user: userId });
  return error ? [] : ((data as Repeat[]) ?? []);
}

/** Her içeriğin ulaştığı en yüksek rozet; özel adı varsa onunla. */
export function repeatBadges(repeats: Repeat[]): RepeatBadge[] {
  return repeats.flatMap((r) => {
    const level = REPEAT_STEPS.filter((s) => r.times >= s).length - 1;
    if (level < 0) return [];
    const own = repeatTitleOf({ type: r.type, names: [r.title, ...r.names], year: r.year });
    return [
      {
        id: `again:${r.media_id}:${REPEAT_STEPS[level]}`,
        mediaId: r.media_id,
        level: level as RepeatBadge["level"],
        emoji: own?.emoji ?? LEVEL_EMOJI[level],
        name: own ? t(`badges.repeat.titles.${own.key}`) : t(`badges.repeat.levels.l${level as RepeatBadge["level"]}`),
        title: r.title,
        detail: t("badges.repeat.times", { title: r.title, count: r.times }),
        times: r.times,
        earned: true as const,
      },
    ];
  });
}
