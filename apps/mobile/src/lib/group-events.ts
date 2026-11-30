import { dateLocale, formatDate, formatTime, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export type Rsvp = "yes" | "maybe" | "no";

export interface GroupEvent {
  id: string;
  title: string;
  startsAt: string;
  note: string | null;
  createdBy: string | null;
  media: { id: string; title: string; posterUrl: string | null } | null;
  counts: Record<Rsvp, number>;
  mine: Rsvp | null;
}

export async function getUpcomingEvents(groupId: string): Promise<GroupEvent[]> {
  const { data, error } = await supabase.rpc("group_upcoming_events", { p_group: groupId });
  if (error) throw error;
  type Row = {
    id: string;
    title: string;
    starts_at: string;
    note: string | null;
    created_by: string | null;
    media_id: string | null;
    media_title: string | null;
    poster_url: string | null;
    yes_count: number;
    maybe_count: number;
    no_count: number;
    my_response: Rsvp | null;
  };
  return ((data as Row[]) ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    startsAt: r.starts_at,
    note: r.note,
    createdBy: r.created_by,
    media: r.media_id ? { id: r.media_id, title: r.media_title ?? "", posterUrl: r.poster_url } : null,
    counts: { yes: r.yes_count, maybe: r.maybe_count, no: r.no_count },
    mine: r.my_response,
  }));
}

export async function createEvent(input: {
  groupId: string;
  title: string;
  startsAt: Date;
  note: string;
  mediaId: string | null;
}) {
  const { error } = await supabase.from("group_events").insert({
    group_id: input.groupId,
    title: input.title.trim(),
    starts_at: input.startsAt.toISOString(),
    note: input.note.trim() || null,
    media_id: input.mediaId,
  });
  if (error) throw error;
}

export async function respond(eventId: string, response: Rsvp) {
  const { error } = await supabase
    .from("group_event_rsvps")
    .upsert({ event_id: eventId, response, updated_at: new Date().toISOString() }, { onConflict: "event_id,user_id" });
  if (error) throw error;
}

export async function deleteEvent(eventId: string) {
  const { error } = await supabase.from("group_events").delete().eq("id", eventId);
  if (error) throw error;
}

/** "Bugün 21:00", "Yarın 20:30", "Cuma 21:00", "12 Ara 21:00". */
export function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(d) - start(now)) / 86_400_000);
  const time = formatTime(d, { hour: "2-digit", minute: "2-digit" });
  const day =
    diff === 0
      ? t("groupEvents.today")
      : diff === 1
        ? t("groupEvents.tomorrow")
        : diff > 1 && diff < 7
          ? formatDate(d, { weekday: "long" })
          : formatDate(d, { day: "numeric", month: "short" });
  return `${day.charAt(0).toLocaleUpperCase(dateLocale())}${day.slice(1)} ${time}`;
}
