import type { LibraryStatus, Review } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

interface ReviewRow {
  id: string;
  body: string;
  has_spoiler: boolean;
  created_at: string;
  updated_at: string | null;
  user_id: string;
  profiles: { username: string; display_name: string | null; avatar_url: string | null } | null;
}

/** Bir içeriğin yorumları (en yeni önce) ve yazarların puanları. */
export async function listReviews(mediaId: string, limit = 50): Promise<Review[]> {
  const { data, error } = await supabase
    .from("reviews")
    .select("id, body, has_spoiler, created_at, updated_at, user_id, profiles(username, display_name, avatar_url)")
    .eq("media_id", mediaId)
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<ReviewRow[]>();
  if (error) throw error;
  const rows = (data ?? []).filter((r) => r.profiles !== null);

  // Yazarların kütüphane durumunu ve puanını tek sorguda al.
  const library = new Map<string, { status: LibraryStatus; rating: number | null }>();
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  if (userIds.length > 0) {
    const { data: lib } = await supabase
      .from("user_library")
      .select("user_id, status, rating")
      .eq("media_id", mediaId)
      .in("user_id", userIds);
    for (const l of lib ?? []) library.set(l.user_id, { status: l.status, rating: l.rating });
  }

  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    hasSpoiler: r.has_spoiler,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    author: {
      id: r.user_id,
      username: r.profiles!.username,
      displayName: r.profiles!.display_name,
      avatarUrl: r.profiles!.avatar_url,
    },
    authorRating: library.get(r.user_id)?.rating ?? null,
    authorStatus: library.get(r.user_id)?.status ?? null,
  }));
}

/** Kullanıcının yorumunu yazar ya da günceller (içerik başına bir yorum). */
export async function saveReview(
  userId: string,
  mediaId: string,
  input: { body: string; hasSpoiler: boolean },
  existingId?: string,
): Promise<void> {
  const body = input.body.trim();
  const { error } = existingId
    ? await supabase
        .from("reviews")
        .update({ body, has_spoiler: input.hasSpoiler, updated_at: new Date().toISOString() })
        .eq("id", existingId)
        .eq("user_id", userId)
    : await supabase
        .from("reviews")
        .insert({ user_id: userId, media_id: mediaId, body, has_spoiler: input.hasSpoiler });
  if (error) throw error;
}

export async function deleteReview(userId: string, reviewId: string): Promise<void> {
  const { error } = await supabase.from("reviews").delete().eq("id", reviewId).eq("user_id", userId);
  if (error) throw error;
}

/** "az önce", "5 dk önce", "3 gün önce" ya da tarih. */
export function timeAgoTr(iso: string): string {
  const diff = (Date.now() - Date.parse(iso)) / 1000;
  if (diff < 60) return "az önce";
  if (diff < 3600) return `${Math.floor(diff / 60)} dk önce`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} sa önce`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)} gün önce`;
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
