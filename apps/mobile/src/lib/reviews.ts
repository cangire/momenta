import type { LibraryStatus, Review, ReviewReply } from "@momenta/shared";

import { formatDate, t } from "@/lib/i18n";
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
    // Yazar ilişkisi açıkça belirtilmeli: review_likes sayesinde reviews↔profiles arasında
    // ikinci (çoka-çok) bir ilişki de var ve PostgREST belirsiz gömmeyi reddediyor.
    .select(
      "id, body, has_spoiler, created_at, updated_at, user_id, profiles!reviews_user_id_fkey(username, display_name, avatar_url)",
    )
    .eq("media_id", mediaId)
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<ReviewRow[]>();
  if (error) throw error;
  // Sessize aldıklarımın yorumları eser sayfasında görünmez (RLS yalnızca benim sessize aldıklarımı döndürür).
  const { data: mutes } = await supabase.from("mutes").select("muted_id");
  const muted = new Set((mutes ?? []).map((m) => m.muted_id as string));
  const rows = (data ?? []).filter((r) => r.profiles !== null && !muted.has(r.user_id));

  // Beğeni / cevap sayıları ve benim beğenim.
  const stats = new Map<string, { likes: number; replies: number; liked: boolean }>();
  const { data: st } = await supabase.rpc("review_stats", { p_media_id: mediaId });
  for (const r of (st as { review_id: string; likes: number; replies: number; liked_by_me: boolean }[]) ?? []) {
    stats.set(r.review_id, { likes: Number(r.likes), replies: Number(r.replies), liked: r.liked_by_me });
  }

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
    likes: stats.get(r.id)?.likes ?? 0,
    replies: stats.get(r.id)?.replies ?? 0,
    likedByMe: stats.get(r.id)?.liked ?? false,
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
  if (diff < 60) return t("timeAgo.now");
  if (diff < 3600) return t("timeAgo.minutes", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("timeAgo.hours", { n: Math.floor(diff / 3600) });
  if (diff < 7 * 86400) return t("timeAgo.days", { n: Math.floor(diff / 86400) });
  return formatDate(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
}

// ---------------------------------------------------------------------------
// Beğeni ve cevaplar

export async function setReviewLike(userId: string, reviewId: string, like: boolean): Promise<void> {
  const { error } = like
    ? await supabase.from("review_likes").insert({ review_id: reviewId, user_id: userId })
    : await supabase.from("review_likes").delete().eq("review_id", reviewId).eq("user_id", userId);
  // Aynı beğeni iki kez gelirse (çift dokunma) sorun değil.
  if (error && error.code !== "23505") throw error;
}

interface ReplyRow {
  id: string;
  body: string;
  has_spoiler: boolean;
  created_at: string;
  user_id: string;
  profiles: { username: string; display_name: string | null; avatar_url: string | null } | null;
}

export async function listReplies(reviewId: string): Promise<ReviewReply[]> {
  const { data, error } = await supabase
    .from("review_replies")
    .select(
      "id, body, has_spoiler, created_at, user_id, profiles!review_replies_user_id_fkey(username, display_name, avatar_url)",
    )
    .eq("review_id", reviewId)
    .order("created_at")
    .limit(200)
    .returns<ReplyRow[]>();
  if (error) throw error;
  return (data ?? [])
    .filter((r) => r.profiles)
    .map((r) => ({
      id: r.id,
      body: r.body,
      hasSpoiler: r.has_spoiler,
      createdAt: r.created_at,
      author: {
        id: r.user_id,
        username: r.profiles!.username,
        displayName: r.profiles!.display_name,
        avatarUrl: r.profiles!.avatar_url,
      },
    }));
}

export async function addReply(userId: string, reviewId: string, body: string, hasSpoiler: boolean): Promise<void> {
  const { error } = await supabase
    .from("review_replies")
    .insert({ review_id: reviewId, user_id: userId, body: body.trim(), has_spoiler: hasSpoiler });
  if (error) throw error;
}

export async function deleteReply(userId: string, replyId: string): Promise<void> {
  const { error } = await supabase.from("review_replies").delete().eq("id", replyId).eq("user_id", userId);
  if (error) throw error;
}
