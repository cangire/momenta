import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

/** Kişinin "Bunu bana önerme" dediği içerikler (en yeni 1000). Okunamazsa boş: öneriler yine de gelsin. */
export async function notSuggestedIds(db: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data, error } = await db
    .from("not_suggested")
    .select("media_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) console.warn("Önerilmeyenler okunamadı:", error.message);
  return new Set((data ?? []).map((r) => r.media_id as string));
}
