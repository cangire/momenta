import { monthText } from "@/lib/date";
import type { Guide } from "@/lib/guides";
import { money } from "@/lib/money";

/** TL tutar, yüzlüğe yuvarlanmış */
export const roundTry = (v: number) => money(Math.round(v / 100) * 100, "TRY");

export const guideSource = (g: Guide) =>
  g.by === null
    ? "Hazır rehber, tutar tahmin"
    : [`${g.sample ? "Örnek gezgin " : ""}@${g.by}`, g.month ? monthText(g.month) : null].filter(Boolean).join(", ");
