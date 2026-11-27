import type { PersonDetail } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

export interface FollowedPerson {
  personId: string;
  name: string;
  role: string | null;
  photoUrl: string | null;
}

export async function getPersonFollow(personId: string): Promise<{ following: boolean; followers: number }> {
  const [{ data }, { data: count }] = await Promise.all([
    supabase.from("person_follows").select("person_id").eq("person_id", personId).maybeSingle(),
    supabase.rpc("person_follower_count", { p_person: personId }),
  ]);
  return { following: !!data, followers: typeof count === "number" ? count : 0 };
}

export async function followPerson(p: PersonDetail) {
  const { error } = await supabase
    .from("person_follows")
    .insert({ person_id: p.id, name: p.name.slice(0, 200), role: p.role.slice(0, 50), photo_url: p.photoUrl });
  // Zaten takip ediliyorsa (çift dokunma) sorun değil.
  if (error && error.code !== "23505") throw error;
}

export async function unfollowPerson(personId: string) {
  const { error } = await supabase.from("person_follows").delete().eq("person_id", personId);
  if (error) throw error;
}

export async function getFollowedPeople(): Promise<FollowedPerson[]> {
  const { data, error } = await supabase
    .from("person_follows")
    .select("person_id, name, role, photo_url")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ personId: r.person_id, name: r.name, role: r.role, photoUrl: r.photo_url }));
}
