import type { FeedItem, LibraryStatus, MediaType, Recommendation, UserSummary } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

interface ProfileRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

const toUser = (p: ProfileRow): UserSummary => ({
  id: p.id,
  username: p.username,
  displayName: p.display_name,
  avatarUrl: p.avatar_url,
});

// ---------------------------------------------------------------------------
// Kullanıcılar

export async function searchUsers(query: string, myId: string): Promise<UserSummary[]> {
  const q = query.trim().replace(/[%_,()]/g, "");
  if (q.length < 2) return [];
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
    .neq("id", myId)
    .limit(20);
  if (error) throw error;
  return (data ?? []).map(toUser);
}

export async function getUserByUsername(username: string): Promise<UserSummary | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .eq("username", username)
    .maybeSingle();
  return data ? toUser(data) : null;
}

export async function getFollowCounts(userId: string): Promise<{ followers: number; following: number }> {
  const { data } = await supabase.rpc("follow_counts", { p_user_id: userId });
  const row = (data as { followers: number; following: number }[] | null)?.[0];
  return { followers: Number(row?.followers ?? 0), following: Number(row?.following ?? 0) };
}

/** Benim bu kişiyle ilişkim: takip ediyor muyum, engelledim mi. */
export async function getRelation(myId: string, otherId: string) {
  const [follow, block] = await Promise.all([
    supabase.from("follows").select("follower_id").eq("follower_id", myId).eq("following_id", otherId).maybeSingle(),
    supabase.from("blocks").select("blocker_id").eq("blocker_id", myId).eq("blocked_id", otherId).maybeSingle(),
  ]);
  return { following: !!follow.data, blocked: !!block.data };
}

export async function follow(myId: string, otherId: string) {
  const { error } = await supabase.from("follows").insert({ follower_id: myId, following_id: otherId });
  if (error) throw error;
}

export async function unfollow(myId: string, otherId: string) {
  const { error } = await supabase.from("follows").delete().eq("follower_id", myId).eq("following_id", otherId);
  if (error) throw error;
}

/** Takip ettiklerim (öneri gönderirken alıcı listesi). */
export async function listFollowing(myId: string): Promise<UserSummary[]> {
  const { data, error } = await supabase
    .from("follows")
    .select("profiles!follows_following_id_fkey(id, username, display_name, avatar_url)")
    .eq("follower_id", myId)
    .returns<{ profiles: ProfileRow | null }[]>();
  if (error) throw error;
  return (data ?? []).filter((r) => r.profiles).map((r) => toUser(r.profiles!));
}

// ---------------------------------------------------------------------------
// Engelleme ve şikayet

export async function blockUser(myId: string, otherId: string) {
  const { error } = await supabase.from("blocks").insert({ blocker_id: myId, blocked_id: otherId });
  if (error && error.code !== "23505") throw error;
}

export async function unblockUser(myId: string, otherId: string) {
  const { error } = await supabase.from("blocks").delete().eq("blocker_id", myId).eq("blocked_id", otherId);
  if (error) throw error;
}

/** Engellediğim kullanıcılar — yorumlarda ve listelerde gizlemek için. */
export async function getBlockedIds(myId: string): Promise<Set<string>> {
  const { data } = await supabase.from("blocks").select("blocked_id").eq("blocker_id", myId);
  return new Set((data ?? []).map((b) => b.blocked_id));
}

export async function report(myId: string, targetType: "user" | "review" | "reply", targetId: string, reason: string) {
  const { error } = await supabase
    .from("reports")
    .insert({ reporter_id: myId, target_type: targetType, target_id: targetId, reason: reason.slice(0, 500) });
  if (error) throw error;
}

export const REPORT_REASONS = ["Spam", "Taciz veya hakaret", "Uygunsuz içerik", "Spoiler (işaretsiz)", "Diğer"];

// ---------------------------------------------------------------------------
// Akış

interface FeedRow {
  kind: "library" | "review";
  at: string;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  media_id: string;
  media_type: MediaType;
  media_title: string;
  poster_url: string | null;
  status: LibraryStatus | null;
  rating: number | null;
  body: string | null;
  has_spoiler: boolean | null;
}

export async function getFeed(before?: string, limit = 30): Promise<FeedItem[]> {
  const { data, error } = await supabase.rpc("activity_feed", { p_limit: limit, p_before: before ?? null });
  if (error) throw error;
  return ((data as FeedRow[]) ?? []).map((r) => ({
    kind: r.kind,
    at: r.at,
    user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
    media: { id: r.media_id, type: r.media_type, title: r.media_title, posterUrl: r.poster_url },
    status: r.status,
    rating: r.rating,
    body: r.body,
    hasSpoiler: !!r.has_spoiler,
  }));
}

// ---------------------------------------------------------------------------
// Öneriler

export async function sendRecommendations(myId: string, mediaId: string, toUserIds: string[], note: string) {
  if (toUserIds.length === 0) return;
  const { error } = await supabase.from("recommendations").insert(
    toUserIds.map((to) => ({ from_user: myId, to_user: to, media_id: mediaId, note: note.trim() || null })),
  );
  if (error) throw error;
}

interface RecRow {
  id: string;
  note: string | null;
  created_at: string;
  read_at: string | null;
  from: ProfileRow | null;
  media: { id: string; type: MediaType; title: string; poster_url: string | null; year: number | null } | null;
}

export async function getInbox(myId: string): Promise<Recommendation[]> {
  const { data, error } = await supabase
    .from("recommendations")
    .select(
      "id, note, created_at, read_at, from:profiles!recommendations_from_user_fkey(id, username, display_name, avatar_url), media:media_items(id, type, title, poster_url, year)",
    )
    .eq("to_user", myId)
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<RecRow[]>();
  if (error) throw error;
  const blocked = await getBlockedIds(myId);
  return (data ?? [])
    .filter((r) => r.from && r.media && !blocked.has(r.from.id))
    .map((r) => ({
      id: r.id,
      from: toUser(r.from!),
      media: { id: r.media!.id, type: r.media!.type, title: r.media!.title, posterUrl: r.media!.poster_url, year: r.media!.year },
      note: r.note,
      createdAt: r.created_at,
      readAt: r.read_at,
    }));
}

export async function unreadCount(myId: string): Promise<number> {
  const { count } = await supabase
    .from("recommendations")
    .select("id", { count: "exact", head: true })
    .eq("to_user", myId)
    .is("read_at", null);
  return count ?? 0;
}

export async function markAllRead(myId: string) {
  await supabase.from("recommendations").update({ read_at: new Date().toISOString() }).eq("to_user", myId).is("read_at", null);
}

export async function deleteRecommendation(id: string) {
  await supabase.from("recommendations").delete().eq("id", id);
}
