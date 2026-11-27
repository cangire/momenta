import type { LibraryStatus, MediaType } from "@momenta/shared";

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
  if (diff === 0) return "Bugün";
  if (diff === 1) return "Yarın";
  if (diff === -1) return "Dün";
  const weekday = d.toLocaleDateString("tr-TR", { weekday: "long" });
  if (diff > 1 && diff < 7) return weekday.charAt(0).toLocaleUpperCase("tr") + weekday.slice(1);
  return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short" });
}
