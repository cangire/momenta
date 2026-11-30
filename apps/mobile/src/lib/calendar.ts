import type { LibraryStatus, MediaType } from "@momenta/shared";

import { dateLocale, t } from "@/lib/i18n";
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
    label: r.label,
    approximate: r.label.startsWith("Tahmini"),
  }));
}

/** "Bugün", "Yarın", hafta içi gün adı ya da "12 Aralık Cuma". */
export function dayTitle(date: string, now = new Date()): string {
  const d = new Date(`${date}T12:00:00`);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(d) - start(now)) / 86_400_000);
  if (diff === 0) return t("calendar.today");
  if (diff === 1) return t("calendar.tomorrow");
  if (diff === -1) return t("calendar.yesterday");
  const weekday = d.toLocaleDateString(dateLocale(), { weekday: "long" });
  if (diff > 1 && diff < 7) return weekday.charAt(0).toLocaleUpperCase(dateLocale()) + weekday.slice(1);
  return d.toLocaleDateString(dateLocale(), { day: "numeric", month: "long", weekday: "short" });
}

/**
 * Yeni eklenen içeriklerin tarihlerini hemen hesaplat (gece işini beklemeden takvimde görünsün).
 * Sunucu yalnızca kullanıcının kütüphanesindekileri ve son 6 saatte taranmamışları işler. Kaç içerik tarandığını döner.
 */
export async function refreshCalendarFor(mediaIds: string[]): Promise<number> {
  if (mediaIds.length === 0) return 0;
  const { data } = await supabase.functions.invoke<{ checked: number }>("release-calendar", {
    body: { mediaIds: mediaIds.slice(0, 20) },
  });
  return data?.checked ?? 0;
}

/** Takvim ekranı: son 3 günde eklenen / değiştirilen film, dizi, anime ve oyunları tazele. */
export async function refreshRecentAdds(userId: string): Promise<number> {
  const since = new Date(Date.now() - 3 * 86400_000).toISOString();
  const { data } = await supabase
    .from("user_library")
    .select("media_id, media:media_items!inner(type)")
    .eq("user_id", userId)
    .in("status", ["planned", "in_progress", "completed"])
    .in("media.type", ["movie", "tv", "anime", "game"])
    .gte("updated_at", since)
    .order("updated_at", { ascending: false })
    .limit(20);
  return refreshCalendarFor((data ?? []).map((r) => r.media_id as string));
}
