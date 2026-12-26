import type { LibraryStatus, MediaType } from "@momenta/shared";

import { dateLocale, getLocale, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export interface CalendarEvent {
  mediaId: string;
  type: MediaType;
  title: string;
  posterUrl: string | null;
  status: LibraryStatus;
  kind: "release" | "episode" | "season";
  date: string; // YYYY-MM-DD
  label: string;
  /** IGDB'nin yıl / çeyrek sonu tarihi: kesin değil. */
  approximate: boolean;
  /** Dizinin yayın sıklığı (sunucu yalnızca ilk olayın etiketine yazar). */
  cadence: Cadence | null;
}

export type Cadence =
  "günlük" | "haftada birkaç bölüm" | "haftalık" | "iki haftada bir" | "aylık";
const CADENCES: Cadence[] = [
  "günlük",
  "haftada birkaç bölüm",
  "haftalık",
  "iki haftada bir",
  "aylık",
];

/** Bölüm bölüm yayınlananlar (sıklığa göre sıralanır). */
const EPISODIC = new Set(["tv", "anime", "podcast", "youtube"]);

/**
 * Takvim gününde posteri gösterilecek olayın önceliği (küçük önce): film, oyun, kitap, albüm çıkışı > aylık >
 * iki haftada bir > haftalık (ya da bilinmeyen) > haftada birkaç > günlük dizi / anime / podcast > makale.
 */
export function posterRank(e: CalendarEvent, cadenceOf: Map<string, Cadence>): number {
  if (e.type === "article") return 9;
  if (!EPISODIC.has(e.type)) return 0;
  const c = cadenceOf.get(e.mediaId) ?? e.cadence;
  if (c === "aylık") return 1;
  if (c === "iki haftada bir") return 2;
  if (c === "haftada birkaç bölüm") return 4;
  if (c === "günlük") return 5;
  return 3;
}

export async function getMyCalendar(): Promise<CalendarEvent[]> {
  const { data, error } = await supabase.rpc("my_calendar");
  if (error) throw error;
  type Row = {
    media_id: string;
    media_type: MediaType;
    title: string;
    poster_url: string | null;
    status: LibraryStatus;
    kind: CalendarEvent["kind"];
    event_date: string;
    label: string;
  };
  return ((data as Row[]) ?? []).map((r) => ({
    mediaId: r.media_id,
    type: r.media_type,
    title: r.title,
    posterUrl: r.poster_url,
    status: r.status,
    kind: r.kind,
    date: r.event_date,
    label: calendarLabel(r.label),
    approximate: r.label.startsWith("Tahmini"),
    cadence:
      CADENCES.find((c) => r.label.endsWith(` · ${c}`)) ??
      (r.label.includes("her gün yeni bölüm") ? "günlük" : null),
  }));
}

/** Etiketler sunucuda Türkçe saklanır; İngilizce arayüzde çevrilir. */
export function calendarLabel(label: string): string {
  if (getLocale() !== "en") return label;
  const fixed: Record<string, string> = {
    Çıkış: "Release",
    "Türkiye'de vizyonda": "In theaters in Türkiye",
    Dijitalde: "Digital release",
    "Yayına başlıyor": "Premieres",
  };
  if (fixed[label]) return fixed[label];
  const suffix: Record<string, string> = {
    "her gün yeni bölüm": "new episode daily",
    "ara öncesi son bölüm": "last before a break",
    "aradan dönüyor": "back from break",
    günlük: "daily",
    "haftada birkaç bölüm": "several a week",
    haftalık: "weekly",
    "iki haftada bir": "every two weeks",
    aylık: "monthly",
  };
  let m: RegExpMatchArray | null;
  if ((m = label.match(/^(.+) · (.+)$/)) && suffix[m[2]])
    return `${calendarLabel(m[1])} · ${suffix[m[2]]}`;
  if ((m = label.match(/^(\d+)\. sezon finali \((\d+)\. bölüm\)$/)))
    return `Season ${m[1]} finale (episode ${m[2]})`;
  if ((m = label.match(/^Final \((\d+)\. bölüm\)$/)))
    return `Finale (episode ${m[1]})`;
  if ((m = label.match(/^Yeni bölüm bekleniyor · (.+)$/))) return `New episode expected · ${suffix[m[1]] ?? m[1]}`;
  if ((m = label.match(/^Yeni bölüm: (.+)$/))) return `New episode: ${m[1]}`;
  if ((m = label.match(/^Yeni video bekleniyor · (.+)$/))) return `New video expected · ${suffix[m[1]] ?? m[1]}`;
  if ((m = label.match(/^Yeni video: (.+)$/))) return `New video: ${m[1]}`;
  if ((m = label.match(/^Tahmini: (.+)$/))) return `Expected: ${m[1]}`;
  if ((m = label.match(/^(\d+)\. sezon (\d+)\. bölüm$/)))
    return `Season ${m[1]}, episode ${m[2]}`;
  if ((m = label.match(/^(\d+)\. sezon başlıyor$/)))
    return `Season ${m[1]} starts`;
  if ((m = label.match(/^(\d+)\. bölüm$/))) return `Episode ${m[1]}`;
  if ((m = label.match(/^(.+)\. sayı$/))) return `Issue #${m[1]}`;
  return label;
}

/** Seçili günden sonrası: her içerikten yalnızca ilk olay (aynı dizinin bölümleri listeyi uzatmasın), en çok `max`. */
export function upcomingEvents(events: CalendarEvent[], day: string, max = 12): CalendarEvent[] {
  const seen = new Set<string>();
  return events
    .filter((e) => !e.approximate && e.date > day)
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((e) => !seen.has(e.mediaId) && !!seen.add(e.mediaId))
    .slice(0, max);
}

/** Satırın yanındaki tarih: "2 Oca" + "Cuma" (yarınsa "Yarın", altı aydan uzaksa yıl). */
export function shortDate(date: string, now = new Date()): { day: string; sub: string } {
  const d = new Date(`${date}T12:00:00`);
  const diff = Math.round((d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 86_400_000);
  return {
    day: d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" }),
    sub:
      diff === 0
        ? t("calendar.today")
        : diff === 1
          ? t("calendar.tomorrow")
          : diff > 180
            ? String(d.getFullYear())
            : d.toLocaleDateString(dateLocale(), { weekday: "long" }),
  };
}

/** "Bugün", "Yarın", hafta içi gün adı ya da "12 Aralık Cuma". */
export function dayTitle(date: string, now = new Date()): string {
  const d = new Date(`${date}T12:00:00`);
  const start = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(d) - start(now)) / 86_400_000);
  if (diff === 0) return t("calendar.today");
  if (diff === 1) return t("calendar.tomorrow");
  if (diff === -1) return t("calendar.yesterday");
  const weekday = d.toLocaleDateString(dateLocale(), { weekday: "long" });
  if (diff > 1 && diff < 7)
    return weekday.charAt(0).toLocaleUpperCase(dateLocale()) + weekday.slice(1);
  return d.toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "long",
    weekday: "short",
  });
}

/**
 * Yeni eklenen içeriklerin tarihlerini hemen hesaplat (gece işini beklemeden takvimde görünsün).
 * Sunucu yalnızca kullanıcının kütüphanesindekileri ve son 6 saatte taranmamışları işler. Kaç içerik tarandığını döner.
 */
export async function refreshCalendarFor(mediaIds: string[]): Promise<number> {
  if (mediaIds.length === 0) return 0;
  const { data } = await supabase.functions.invoke<{ checked: number }>(
    "release-calendar",
    {
      body: { mediaIds: mediaIds.slice(0, 20) },
    },
  );
  return data?.checked ?? 0;
}

/** Takvim ekranı: son 3 günde eklenen / değiştirilen film, dizi, anime, manga, novel ve oyunları tazele. */
export async function refreshRecentAdds(userId: string): Promise<number> {
  const since = new Date(Date.now() - 3 * 86400_000).toISOString();
  const { data } = await supabase
    .from("user_library")
    .select("media_id, media:media_items!inner(type)")
    .eq("user_id", userId)
    .in("status", ["planned", "in_progress", "completed"])
    .in("media.type", ["movie", "tv", "anime", "manga", "novel", "game", "book", "podcast", "audiobook", "comic", "youtube"])
    .gte("updated_at", since)
    .order("updated_at", { ascending: false })
    .limit(20);
  return refreshCalendarFor((data ?? []).map((r) => r.media_id as string));
}
