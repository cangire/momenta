import { supabase } from "@/lib/supabase";

/** "Konsere gidiyorum" kaydı: yalnızca sahibi görür. */
export interface Concert {
  id: string;
  /** Sanatçı sayfasının kimliği; elle yazıldıysa null. */
  personId: string | null;
  artist: string;
  photoUrl: string | null;
  day: string; // YYYY-MM-DD
  venue: string | null;
  /** Konser günü sabahı bildirim (baştan kapalı). */
  remind: boolean;
}

export type ConcertArtist = Pick<Concert, "personId" | "artist" | "photoUrl">;

interface Row {
  id: string;
  person_id: string | null;
  artist: string;
  photo_url: string | null;
  day: string;
  venue: string | null;
  remind: boolean;
}

/** Konserlerim, tarih sırasıyla; `personId` verilirse yalnızca o sanatçınınkiler. */
export async function listConcerts(userId: string, personId?: string): Promise<Concert[]> {
  let q = supabase
    .from("concerts")
    .select("id, person_id, artist, photo_url, day, venue, remind")
    .eq("user_id", userId);
  if (personId) q = q.eq("person_id", personId);
  const { data, error } = await q.order("day").limit(500);
  if (error) throw error;
  return ((data as Row[] | null) ?? []).map((r) => ({
    id: r.id,
    personId: r.person_id,
    artist: r.artist,
    photoUrl: r.photo_url,
    day: r.day,
    venue: r.venue,
    remind: r.remind,
  }));
}

/** `id` varsa tarih ve yer (elle yazıldıysa sanatçı) güncellenir, yoksa yeni kayıt. */
export async function saveConcert(c: Omit<Concert, "id"> & { id?: string }): Promise<void> {
  const row = { artist: c.artist.trim(), day: c.day, venue: c.venue?.trim() || null, remind: c.remind };
  const { error } = c.id
    ? await supabase.from("concerts").update(row).eq("id", c.id)
    : await supabase.from("concerts").insert({ ...row, person_id: c.personId, photo_url: c.photoUrl });
  if (error) throw error;
}

export async function deleteConcert(id: string): Promise<void> {
  const { error } = await supabase.from("concerts").delete().eq("id", id);
  if (error) throw error;
}

/** Sanatçı sayfası mı: konser düğmesi yalnızca müzikte (Apple Music; eski kayıtlarda Deezer kimliği). */
export const isMusician = (personId: string) => /^(am|dz):/.test(personId);
