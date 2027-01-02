import type {
  ChatGif,
  ChatMessage,
  CreationKind,
  FeedItem,
  LibraryStatus,
  MediaType,
  MemeImage,
  Recommendation,
  RecommendationThread,
  UserSummary,
} from "@momenta/shared";

import { asReported, isThreadVisible } from "@/lib/conversations";
import { reportGroupPhoto } from "@/lib/group-photo";
import { getReportedMessageIds, reportMessage } from "@/lib/message-reports";
import { supabase } from "@/lib/supabase";

interface ProfileRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_supporter?: boolean;
  is_private?: boolean;
}

const toUser = (p: ProfileRow): UserSummary => ({
  id: p.id,
  username: p.username,
  displayName: p.display_name,
  avatarUrl: p.avatar_url,
  ...(p.is_supporter !== undefined ? { isSupporter: p.is_supporter } : {}),
  ...(p.is_private !== undefined ? { isPrivate: p.is_private } : {}),
});

// ---------------------------------------------------------------------------
// Kullanıcılar

/** Benim bu kişiyle ilişkim; aramada ve önerilerde satırın sağındaki düğme bunu gösterir. */
export type FollowState = "none" | "following" | "requested";
export type FoundUser = UserSummary & { followState: FollowState };

/** Kişi arama: Türkçe harf, "@" ve kelime sırası fark etmez; sıralama sunucuda (search_people). Kendim ve aramızda engel olanlar çıkmaz. */
export async function searchUsers(query: string): Promise<FoundUser[]> {
  const q = query.replace(/@/g, "").trim();
  if (q.length < 2) return [];
  const { data, error } = await supabase.rpc("search_people", { p_query: q });
  if (error) throw error;
  return ((data ?? []) as (ProfileRow & { follow_state: FollowState })[]).map((p) => ({
    ...toUser(p),
    followState: p.follow_state,
  }));
}

export async function getUserByUsername(username: string): Promise<UserSummary | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, is_supporter, is_private")
    .eq("username", username)
    .maybeSingle();
  return data ? toUser(data) : null;
}

export async function getFollowCounts(userId: string): Promise<{ followers: number; following: number }> {
  const { data } = await supabase.rpc("follow_counts", { p_user_id: userId });
  const row = (data as { followers: number; following: number }[] | null)?.[0];
  return { followers: Number(row?.followers ?? 0), following: Number(row?.following ?? 0) };
}

/** Benim bu kişiyle ilişkim: takip ediyor muyum (ya da istek bekliyor mu), engelledim mi, sessize aldım mı. */
export async function getRelation(myId: string, otherId: string) {
  const [follow, block, mute, request] = await Promise.all([
    supabase.from("follows").select("follower_id").eq("follower_id", myId).eq("following_id", otherId).maybeSingle(),
    supabase.from("blocks").select("blocker_id").eq("blocker_id", myId).eq("blocked_id", otherId).maybeSingle(),
    supabase.from("mutes").select("muter_id").eq("muter_id", myId).eq("muted_id", otherId).maybeSingle(),
    supabase
      .from("follow_requests")
      .select("requester_id")
      .eq("requester_id", myId)
      .eq("target_id", otherId)
      .maybeSingle(),
  ]);
  return { following: !!follow.data, blocked: !!block.data, muted: !!mute.data, requested: !!request.data };
}

export interface PersonSuggestion extends UserSummary {
  /** Kütüphanede ortak içerik sayısı. */
  common: number;
  /** Neden önerildi: ortak içerik, aynı sanatçı ya da aynı tür. */
  reason: SuggestionReason | null;
}

export interface SuggestionReason {
  kind: "title" | "artist" | "genre";
  type: MediaType;
  /** İçerik adı, sanatçı ya da (katalogdaki Türkçe) tür adı. */
  value: string;
  /** İkisi de şu an sürdürüyor (oynuyor / izliyor / okuyor / dinliyor). */
  now: boolean;
}

interface SuggestionRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  common: number | null;
  reason?: { kind?: string; type?: string; value?: string; now?: boolean } | null;
}

/** Bilinmeyen ya da eksik neden (eski sunucu, yeni bir neden türü) yok sayılır. */
function toReason(r: SuggestionRow["reason"]): SuggestionReason | null {
  if (!r?.value || !r.type || !(r.kind === "title" || r.kind === "artist" || r.kind === "genre")) return null;
  return { kind: r.kind, type: r.type as MediaType, value: r.value, now: r.now === true };
}

/** Tanıyabileceğin kişiler (ortak içeriğe, sonra takipçiye göre; gizli / engelli / takip edilenler hariç). */
export async function suggestPeople(limit = 8): Promise<PersonSuggestion[]> {
  const { data, error } = await supabase.rpc("suggest_people", { p_limit: limit });
  if (error) throw error;
  return ((data ?? []) as SuggestionRow[]).map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    common: r.common ?? 0,
    reason: toReason(r.reason),
  }));
}

/** Takip ettiğim kişi sayısı (akıştaki öneri şeridi için). */
export async function myFollowingCount(myId: string): Promise<number> {
  const { count, error } = await supabase
    .from("follows")
    .select("following_id", { count: "exact", head: true })
    .eq("follower_id", myId);
  if (error) throw error;
  return count ?? 0;
}

/** Takip et; hesap gizliyse istek gönderilir ("requested"). */
export async function follow(_myId: string, otherId: string): Promise<"following" | "requested"> {
  const { data, error } = await supabase.rpc("follow_user", { p_target: otherId });
  if (error) throw error;
  return data === "requested" ? "requested" : "following";
}

/** Takipten çık; bekleyen istek varsa geri çekilir. */
export async function unfollow(myId: string, otherId: string) {
  const [{ error }, { error: reqError }] = await Promise.all([
    supabase.from("follows").delete().eq("follower_id", myId).eq("following_id", otherId),
    supabase.from("follow_requests").delete().eq("requester_id", myId).eq("target_id", otherId),
  ]);
  if (error) throw error;
  if (reqError) throw reqError;
}

export interface FollowRequest {
  user: UserSummary;
  createdAt: string;
}

/** Bana gelen takip istekleri. */
export async function listFollowRequests(): Promise<FollowRequest[]> {
  const { data, error } = await supabase.rpc("my_follow_requests");
  if (error) throw error;
  return ((data as (ProfileRow & { created_at: string })[] | null) ?? []).map((r) => ({
    user: toUser(r),
    createdAt: r.created_at,
  }));
}

export async function respondFollowRequest(requesterId: string, accept: boolean) {
  const { error } = await supabase.rpc("respond_follow_request", { p_requester: requesterId, p_accept: accept });
  if (error) throw error;
}

/** Gizli hesap; kapatınca bekleyen istekler kabul edilir. */
export async function setPrivateAccount(isPrivate: boolean) {
  const { error } = await supabase.rpc("set_private_account", { p_private: isPrivate });
  if (error) throw error;
}

/** Takip ettiklerim (öneri gönderirken alıcı listesi). */
/** Takip satırlarındaki kişiler, en yeni takip önce. Sunucu tek seferde en çok 1000 satır verir; kalanı da istenir. */
async function followList(myId: string, mine: "follower_id" | "following_id"): Promise<UserSummary[]> {
  const other = mine === "follower_id" ? "following_id" : "follower_id";
  const out: UserSummary[] = [];
  for (let from = 0; ; from += FOLLOW_PAGE) {
    const { data, error } = await supabase
      .from("follows")
      .select(`profiles!follows_${other}_fkey(id, username, display_name, avatar_url)`)
      .eq(mine, myId)
      .order("created_at", { ascending: false })
      .order(other)
      .range(from, from + FOLLOW_PAGE - 1)
      .returns<{ profiles: ProfileRow | null }[]>();
    if (error) throw error;
    const rows = data ?? [];
    out.push(...rows.filter((r) => r.profiles).map((r) => toUser(r.profiles!)));
    if (rows.length < FOLLOW_PAGE) return out;
  }
}
const FOLLOW_PAGE = 1000;

export const listFollowing = (myId: string) => followList(myId, "follower_id");
export const listFollowers = (myId: string) => followList(myId, "following_id");

/** Takipçini çıkar; ona bildirim gitmez. */
export async function removeFollower(otherId: string) {
  const { error } = await supabase.rpc("remove_follower", { p_user: otherId });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Sessize alma: takipten çıkmadan paylaşımlarını görmemek (akışlar, eser sayfaları). Karşı taraf bilmez.

export async function muteUser(myId: string, otherId: string) {
  const { error } = await supabase.from("mutes").insert({ muter_id: myId, muted_id: otherId });
  if (error && error.code !== "23505") throw error;
}

export async function unmuteUser(myId: string, otherId: string) {
  const { error } = await supabase.from("mutes").delete().eq("muter_id", myId).eq("muted_id", otherId);
  if (error) throw error;
}

/** Sessize aldıklarım (Ayarlar'daki liste). */
export async function listMuted(myId: string): Promise<UserSummary[]> {
  const { data, error } = await supabase
    .from("mutes")
    .select("profiles!mutes_muted_id_fkey(id, username, display_name, avatar_url)")
    .eq("muter_id", myId)
    .order("created_at", { ascending: false })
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

/** Engellediklerim (Ayarlar'daki liste), en son engellenen üstte. */
export async function listBlocked(myId: string): Promise<UserSummary[]> {
  const { data, error } = await supabase
    .from("blocks")
    .select("profiles!blocks_blocked_id_fkey(id, username, display_name, avatar_url)")
    .eq("blocker_id", myId)
    .order("created_at", { ascending: false })
    .returns<{ profiles: ProfileRow | null }[]>();
  if (error) throw error;
  return (data ?? []).filter((r) => r.profiles).map((r) => toUser(r.profiles!));
}

/** Engellediğim kullanıcılar — yorumlarda ve listelerde gizlemek için. */
export async function getBlockedIds(myId: string): Promise<Set<string>> {
  const { data } = await supabase.from("blocks").select("blocked_id").eq("blocker_id", myId);
  return new Set((data ?? []).map((b) => b.blocked_id));
}

export type ReportTarget =
  "user" | "review" | "reply" | "meme" | "creation" | "comment" | "post" | "poll" | "message" | "group_message" | "group_photo";

export async function report(myId: string, targetType: ReportTarget, targetId: string, reason: string) {
  if (targetType === "group_photo") return reportGroupPhoto(targetId, reason);
  if (targetType === "message" || targetType === "group_message")
    return reportMessage(targetId, targetType === "group_message", reason);
  const { error } = await supabase
    .from("reports")
    .insert({ reporter_id: myId, target_type: targetType, target_id: targetId, reason: reason.slice(0, 500) });
  if (error) throw error;
}

export const REPORT_REASONS = ["Spam", "Taciz veya hakaret", "Uygunsuz içerik", "Spoiler (işaretsiz)", "Diğer"];

// ---------------------------------------------------------------------------
// Akış

interface FeedRow {
  kind: FeedItem["kind"];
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
  list_id: string | null;
  list_title: string | null;
  list_count: number | null;
  list_covers: string[] | null;
  reason?: string | null;
  meme_id: string | null;
  meme_image: string | null;
  meme_aspect: number | null;
  meme_top: string | null;
  meme_bottom: string | null;
  creation_id: string | null;
  creation_kind: CreationKind | null;
  repost_count?: number | null;
  reposters?: string[] | null;
  post_id?: string | null;
}

/** Gönderinin kimliği: aynı gönderi (asıl ve yeniden gönderilmiş hâli) tek kartta birleşsin. */
export function postKey(i: FeedItem): string {
  if (i.kind === "meme") return `meme:${i.meme?.id}`;
  if (i.kind === "creation") return `creation:${i.creation?.id}`;
  if (i.kind === "list") return `list:${i.list?.id}`;
  if (i.kind === "post") return `post:${i.post?.id}`;
  return `${i.kind}:${i.user.id}:${i.media.id}`;
}

/** Sayfaları eklerken aynı gönderiyi ikinci kez gösterme. */
export function appendFeed(prev: FeedItem[], next: FeedItem[]): FeedItem[] {
  const seen = new Set(prev.map(postKey));
  return [...prev, ...next.filter((i) => !seen.has(postKey(i)))];
}

/**
 * Takip akışı: takip ettiklerinin hareketleri + yeniden gönderdikleri. Asıl paylaşanı da takip ediyorsan gönderi bir
 * kez görünür, üstünde kimlerin yeniden gönderdiği yazar; etmiyorsan yeniden gönderenin üzerinden gelir.
 */
export async function getFeed(before?: string, limit = 30): Promise<FeedItem[]> {
  const [own, reposted] = await Promise.all([
    supabase.rpc("activity_feed", { p_limit: limit, p_before: before ?? null, p_posts: true }),
    supabase.rpc("feed_reposts", { p_limit: limit, p_before: before ?? null, p_posts: true }),
  ]);
  if (own.error) throw own.error;
  const items = ((own.data as FeedRow[]) ?? []).map(mapFeedRow);
  if (reposted.error) return items;
  const byKey = new Map(items.map((i) => [postKey(i), i]));
  for (const r of ((reposted.data as FeedRow[]) ?? []).map(mapFeedRow)) {
    const same = byKey.get(postKey(r));
    if (same) same.reposts = r.reposts;
    else {
      byKey.set(postKey(r), r);
      items.push(r);
    }
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Akış > Sana özel: takip etmediklerinden sana uygun gönderiler (sıralı; sayfalama ofsetle). */
export async function getForYouFeed(offset = 0, limit = 30): Promise<FeedItem[]> {
  const { data, error } = await supabase.rpc("for_you_feed", { p_limit: limit, p_offset: offset, p_posts: true });
  if (error) throw error;
  return ((data as FeedRow[]) ?? []).map(mapFeedRow);
}

function mapFeedRow(r: FeedRow): FeedItem {
  return {
    kind: r.kind,
    at: r.at,
    user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
    // Bağımsız GIF / memelerde içerik yok: boş kimlik (kart içerik satırını göstermez).
    media: { id: r.media_id ?? "", type: r.media_type, title: r.media_title ?? "", posterUrl: r.poster_url },
    status: r.status,
    rating: r.rating,
    body: r.body,
    hasSpoiler: !!r.has_spoiler,
    list: r.list_id
      ? { id: r.list_id, title: r.list_title ?? "", count: r.list_count ?? 0, covers: r.list_covers ?? [] }
      : null,
    reason: r.reason ?? null,
    creation: r.creation_id && r.creation_kind ? { id: r.creation_id, kind: r.creation_kind } : null,
    post: r.post_id ? { id: r.post_id } : null,
    meme:
      r.meme_id && r.meme_image
        ? {
            id: r.meme_id,
            imageUrl: r.meme_image,
            aspect: r.meme_aspect ?? 16 / 9,
            topText: r.meme_top,
            bottomText: r.meme_bottom,
          }
        : null,
    reposts: r.repost_count ? { count: r.repost_count, names: r.reposters ?? [] } : null,
  };
}

// ---------------------------------------------------------------------------
// Beğeni ve yeniden gönderi (akış kartları)

export type PostType = "library" | "review" | "meme" | "creation" | "list" | "post";

/** Kart için hedef: kütüphane hareketi ve yorum (kişi, içerik) ile, diğerleri kimlikle. */
export function postTarget(i: FeedItem): { t: PostType; id?: string; u?: string; m?: string } {
  if (i.kind === "meme") return { t: "meme", id: i.meme?.id };
  if (i.kind === "creation") return { t: "creation", id: i.creation?.id };
  if (i.kind === "list") return { t: "list", id: i.list?.id };
  if (i.kind === "post") return { t: "post", id: i.post?.id };
  return { t: i.kind, u: i.user.id, m: i.media.id };
}

export interface PostStats {
  likes: number;
  liked: boolean;
  reposts: number;
  reposted: boolean;
  /** Yalnızca takipçilere açık gönderi: yeniden paylaşılamaz. */
  locked?: boolean;
}

// Kartlar sayıları tek tek ister; aynı anda gelenler tek istekte toplanır.
let statQueue: { k: string; target: ReturnType<typeof postTarget>; resolve: (s: PostStats | null) => void }[] = [];
let statTimer: ReturnType<typeof setTimeout> | null = null;

export function postStats(i: FeedItem): Promise<PostStats | null> {
  return new Promise((resolve) => {
    statQueue.push({ k: postKey(i), target: postTarget(i), resolve });
    if (statTimer) return;
    statTimer = setTimeout(async () => {
      const batch = statQueue;
      statQueue = [];
      statTimer = null;
      const { data } = await supabase.rpc("feed_stats", {
        p_items: batch.map((b) => ({ k: b.k, t: b.target.t, id: b.target.id, u: b.target.u, m: b.target.m })),
      });
      type Row = { k: string; likes: number; liked: boolean; reposts: number; reposted: boolean; locked: boolean };
      const map = new Map(((data as Row[]) ?? []).map((r) => [r.k, r]));
      batch.forEach((b) => {
        const r = map.get(b.k);
        b.resolve(
          r
            ? {
                likes: Number(r.likes),
                liked: r.liked,
                reposts: Number(r.reposts),
                reposted: r.reposted,
                locked: r.locked === true,
              }
            : null,
        );
      });
    }, 40);
  });
}

export interface CommentPreview {
  id: string;
  body: string;
  /** Yoruma eklenen GIF, çıkartma ya da anlık (yalnızca türü). */
  attachment?: "gif" | "sticker" | "meme" | null;
  createdAt: string;
  user: UserSummary;
}

/** Kartın altındaki son yorumlar: toplam, son 2 yorum ve spoiler koruması (bağlı içeriği bitirmediysen). */
export interface CommentPreviews {
  total: number;
  guarded: boolean;
  comments: CommentPreview[];
}

let previewQueue: {
  k: string;
  target: ReturnType<typeof postTarget>;
  resolve: (p: CommentPreviews) => void;
}[] = [];
let previewTimer: ReturnType<typeof setTimeout> | null = null;

export function commentPreviews(i: FeedItem): Promise<CommentPreviews> {
  return new Promise((resolve) => {
    previewQueue.push({ k: postKey(i), target: postTarget(i), resolve });
    if (previewTimer) return;
    previewTimer = setTimeout(async () => {
      const batch = previewQueue;
      previewQueue = [];
      previewTimer = null;
      const { data } = await supabase.rpc("comment_previews", {
        p_items: batch.map((b) => ({ k: b.k, t: b.target.t, id: b.target.id, u: b.target.u, m: b.target.m })),
      });
      type Row = {
        k: string;
        total: number;
        guarded: boolean;
        id: string;
        body: string;
        created_at: string;
        user_id: string;
        username: string;
        display_name: string | null;
        avatar_url: string | null;
        attachment?: CommentPreview["attachment"];
      };
      const map = new Map<string, CommentPreviews>();
      for (const r of (data as Row[]) ?? []) {
        const entry = map.get(r.k) ?? { total: Number(r.total), guarded: r.guarded, comments: [] };
        entry.comments.push({
          id: r.id,
          body: r.body,
          attachment: r.attachment ?? null,
          createdAt: r.created_at,
          user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
        });
        map.set(r.k, entry);
      }
      batch.forEach((b) => b.resolve(map.get(b.k) ?? { total: 0, guarded: false, comments: [] }));
    }, 40);
  });
}

export async function setPostLike(i: FeedItem, on: boolean) {
  const tg = postTarget(i);
  const { error } = await supabase.rpc("set_post_like", {
    p_type: tg.t,
    p_id: tg.id ?? null,
    p_user: tg.u ?? null,
    p_media: tg.m ?? null,
    p_on: on,
  });
  if (error) throw error;
}

export async function setRepost(i: FeedItem, on: boolean) {
  const tg = postTarget(i);
  const { error } = await supabase.rpc("set_repost", {
    p_type: tg.t,
    p_id: tg.id ?? null,
    p_user: tg.u ?? null,
    p_media: tg.m ?? null,
    p_on: on,
  });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Öneriler

/** Öneri hedefi: bir içerik ya da (herkese açık) bir liste. */
export type RecTarget = { mediaId: string } | { listId: string };
const targetColumns = (t: RecTarget) =>
  "mediaId" in t ? { media_id: t.mediaId, list_id: null } : { media_id: null, list_id: t.listId };

export async function sendRecommendations(myId: string, target: RecTarget, toUserIds: string[], note: string) {
  if (toUserIds.length === 0) return;
  const { error } = await supabase
    .from("recommendations")
    .insert(
      toUserIds.map((to) => ({ from_user: myId, to_user: to, ...targetColumns(target), note: note.trim() || null })),
    );
  if (error) throw error;
}

/**
 * Bu içerik için arkadaşlarla zaten açılmış sohbetler (iki yönde de): arkadaş kimliği → en yeni öneri.
 * Aynı şeyi ikinci kez önermek yerine var olan sohbete yönlendirmek için.
 */
export async function existingRecommendations(
  myId: string,
  target: RecTarget,
): Promise<Map<string, { id: string; byMe: boolean }>> {
  const col = "mediaId" in target ? "media_id" : "list_id";
  const value = "mediaId" in target ? target.mediaId : target.listId;
  const { data, error } = await supabase
    .from("recommendations")
    .select("id, from_user, to_user, created_at")
    .eq(col, value)
    .or(`from_user.eq.${myId},to_user.eq.${myId}`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const out = new Map<string, { id: string; byMe: boolean }>();
  for (const r of data ?? []) {
    const byMe = r.from_user === myId;
    const other = byMe ? r.to_user : r.from_user;
    if (!out.has(other)) out.set(other, { id: r.id, byMe });
  }
  return out;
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
      "id, note, created_at, read_at, from:profiles!recommendations_from_user_fkey(id, username, display_name, avatar_url), media:media_items(id, type, title:title_l, poster_url:poster_l, year)",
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
      media: {
        id: r.media!.id,
        type: r.media!.type,
        title: r.media!.title,
        posterUrl: r.media!.poster_url,
        year: r.media!.year,
      },
      note: r.note,
      createdAt: r.created_at,
      readAt: r.read_at,
    }));
}

/** Okunmamış gelen öneriler + karşı taraftan okunmamış mesajlar. */
export async function unreadCount(myId: string): Promise<number> {
  const threads = await getThreads(myId).catch(() => []);
  return threads.reduce((n, t) => n + t.unread + (t.direction === "received" && !t.recReadAt ? 1 : 0), 0);
}

export async function markAllRead(myId: string) {
  await supabase
    .from("recommendations")
    .update({ read_at: new Date().toISOString() })
    .eq("to_user", myId)
    .is("read_at", null);
}

export async function deleteRecommendation(id: string) {
  await supabase.from("recommendations").delete().eq("id", id);
}

// ---------------------------------------------------------------------------
// Öneri sohbeti

/** Karşılıklı takipleştiklerim — öneri ve sohbet yalnızca bunlarla mümkün. */
export async function listMutuals(myId: string): Promise<UserSummary[]> {
  const [following, followers] = await Promise.all([
    listFollowing(myId),
    supabase.from("follows").select("follower_id").eq("following_id", myId),
  ]);
  const followsMe = new Set((followers.data ?? []).map((f) => f.follower_id));
  return following.filter((u) => followsMe.has(u.id));
}

interface ThreadRow {
  id: string;
  direction: "received" | "sent";
  created_at: string;
  note: string | null;
  rec_read_at: string | null;
  other_id: string;
  other_username: string;
  other_display_name: string | null;
  other_avatar_url: string | null;
  media_id: string | null;
  media_type: MediaType | null;
  media_title: string | null;
  poster_url: string | null;
  media_year: number | null;
  list_id: string | null;
  list_title: string | null;
  list_count: number | null;
  list_covers: string[] | null;
  last_message: string | null;
  last_message_at: string | null;
  last_sender_id: string | null;
  unread: number;
  last_deleted?: boolean;
  last_reported?: boolean;
  cleared_at?: string | null;
}

/** Kişi sohbetlerinin önerileri. Sildiğin sohbetler gelmez; `cleared` verilirse onlar da gelir (bağlantıyla açınca). */
export async function getThreads(myId: string, opts?: { cleared: boolean }): Promise<RecommendationThread[]> {
  const { data, error } = await supabase.rpc("my_recommendation_threads");
  if (error) throw error;
  const threads = ((data as ThreadRow[]) ?? []).map((r) => ({
    id: r.id,
    direction: r.direction,
    createdAt: r.created_at,
    note: r.note,
    recReadAt: r.rec_read_at,
    other: {
      id: r.other_id,
      username: r.other_username,
      displayName: r.other_display_name,
      avatarUrl: r.other_avatar_url,
    },
    media:
      r.media_id && r.media_type
        ? {
            id: r.media_id,
            type: r.media_type,
            title: r.media_title ?? "",
            posterUrl: r.poster_url,
            year: r.media_year,
          }
        : null,
    list: r.list_id
      ? { id: r.list_id, title: r.list_title ?? "", count: r.list_count ?? 0, covers: r.list_covers ?? [] }
      : null,
    // Yazısız GIF'te metin boş gelir; mesaj yine de vardır.
    lastMessage: r.last_message_at
      ? {
          body: r.last_message ?? "",
          at: r.last_message_at,
          fromMe: r.last_sender_id === myId,
          deleted: !!r.last_deleted,
          reported: !!r.last_reported,
        }
      : null,
    unread: Number(r.unread),
    clearedAt: r.cleared_at ?? null,
  }));
  return opts?.cleared ? threads : threads.filter(isThreadVisible);
}

/** İstek adresi uzamasın diye öneri kimlikleri bu boyda parçalara bölünür. */
const ID_CHUNK = 60;
/** Parça başına en son bu kadar mesaj. */
const MESSAGE_LIMIT = 500;

/** Verilen önerilerin (bir kişiyle olan bütün önerilerin) mesajları, eskiden yeniye. */
export async function getMessages(recIds: string[]): Promise<ChatMessage[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < recIds.length; i += ID_CHUNK) chunks.push(recIds.slice(i, i + ID_CHUNK));
  const [reported, ...parts] = await Promise.all([getReportedMessageIds(), ...chunks.map(messagesOf)]);
  return parts
    .flat()
    .map((m) => (reported.has(m.id) && !m.deleted ? asReported(m) : m))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function messagesOf(recIds: string[]): Promise<ChatMessage[]> {
  const query = () =>
    supabase
      .from("recommendation_messages")
      .select(messageColumns())
      .in("recommendation_id", recIds)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_LIMIT);
  let { data, error } = await query();
  while (dropMissingColumn(error)) ({ data, error } = await query());
  if (error) throw error;
  return ((data ?? []) as unknown as MessageRow[]).map(toChatMessage);
}

const MESSAGE_COLUMNS = "id, recommendation_id, sender_id, body, created_at, read_at, seen_at, meme, gif";
// Bu sütunlar sunucuda henüz yoksa (migration uygulama güncellemesinden önce yayınlanır; bu yalnızca yedek) onlarsız sorgula.
let newColumns = ["poll_id", "deleted_at", "post_type", "post_id", "reply_to", "replies_rec"];
const messageColumns = () => [MESSAGE_COLUMNS, ...newColumns].join(", ");
function dropMissingColumn(error: { message?: string } | null): boolean {
  const missing = newColumns.find((c) => error?.message?.includes(c));
  if (!missing) return false;
  newColumns = newColumns.filter((c) => c !== missing);
  return true;
}
interface MessageRow {
  id: string;
  recommendation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  seen_at?: string | null;
  meme: MemeImage | null;
  gif?: ChatGif | null;
  poll_id?: string | null;
  post_type?: PostType | null;
  post_id?: string | null;
  deleted_at?: string | null;
  reply_to?: string | null;
  replies_rec?: boolean;
}
const toChatMessage = (m: MessageRow): ChatMessage => ({
  id: m.id,
  recommendationId: m.recommendation_id,
  senderId: m.sender_id,
  // Paylaşımda metin yalnızca eski sürümler için bir simge.
  body: m.post_id ? "" : m.body,
  createdAt: m.created_at,
  readAt: m.read_at,
  seenAt: m.seen_at ?? null,
  meme: m.meme ?? null,
  gif: m.gif ?? null,
  pollId: m.poll_id ?? null,
  post: m.post_type && m.post_id ? { type: m.post_type, id: m.post_id } : null,
  deleted: !!m.deleted_at,
  replyTo: m.reply_to ?? null,
  repliesRec: !!m.replies_rec,
});

/** Kendi mesajını iki taraftan da sil; yerinde "silindi" izi kalır. */
export async function deleteMessage(id: string, group = false) {
  const { error } = await supabase.rpc("delete_message", { p_id: id, p_group: group });
  if (error) throw error;
}

/** Kişiyle sohbeti yalnızca kendi listenden sil. Yeni mesaj ya da öneri gelirse sohbet geri gelir, eskiler gelmez. */
export async function clearConversation(otherId: string) {
  const { error } = await supabase.rpc("clear_conversation", { p_other: otherId });
  if (error) throw error;
}

/** Paylaşım mesajının sunucudaki metni (send_post_to_person). */
export const POST_BODY = "🔗";

/** Kişiyle sohbeti aç: varsa o, yoksa önerisiz yeni sohbet. Yalnızca karşılıklı takipleştiklerinle. */
export async function startChat(otherId: string): Promise<string> {
  const { data, error } = await supabase.rpc("start_chat", { p_other: otherId });
  if (error) throw error;
  return data as string;
}

/** Bu kişi seni takip ediyor mu (karşılıklıysa mesaj yazılabilir). */
export async function followsMe(myId: string, userId: string): Promise<boolean> {
  const { count } = await supabase
    .from("follows")
    .select("follower_id", { count: "exact", head: true })
    .eq("follower_id", userId)
    .eq("following_id", myId);
  return !!count;
}

/** Neyi yanıtlıyor: bir mesajı ya da önerinin kendisini. */
export type ReplyRef = { kind: "message" | "rec"; id: string };

/** Mesaj gönder; `memeId` ya da `gif` (KLIPY) verilirse eklenir (yazı boş olabilir). */
export async function sendMessage(
  myId: string,
  recId: string,
  body: string,
  attach?: { memeId?: string; gif?: ChatGif },
  reply?: ReplyRef | null,
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from("recommendation_messages")
    .insert({
      recommendation_id: recId,
      sender_id: myId,
      body: body.trim(),
      meme_id: attach?.memeId ?? null,
      ...(attach?.gif ? { gif: attach.gif } : {}),
      ...(reply?.kind === "message" && newColumns.includes("reply_to") ? { reply_to: reply.id } : {}),
      ...(reply?.kind === "rec" && newColumns.includes("replies_rec") ? { replies_rec: true } : {}),
    })
    .select(messageColumns())
    .single();
  if (error) throw error;
  return toChatMessage(data as unknown as MessageRow);
}

/** Bu önerilerin altındaki karşı taraf mesajlarını ve (alıcıysan) önerilerin kendisini okundu yap. */
export async function markThreadsRead(myId: string, recIds: string[]) {
  if (recIds.length === 0) return;
  const now = new Date().toISOString();
  await Promise.all([
    supabase
      .from("recommendation_messages")
      .update({ read_at: now })
      .in("recommendation_id", recIds)
      .neq("sender_id", myId)
      .is("read_at", null),
    supabase.from("recommendations").update({ read_at: now }).in("id", recIds).eq("to_user", myId).is("read_at", null),
    // Bu sohbetin zildeki bildirimleri de (öneri + mesajlar) okundu sayılsın.
    supabase
      .from("notifications")
      .update({ read_at: now })
      .eq("user_id", myId)
      .in(
        "url",
        recIds.map((id) => `/recommendation/${id}`),
      )
      .is("read_at", null),
  ]);
}

/**
 * Bir kişiyle olan sohbeti canlı dinle; dönen fonksiyon aboneliği kapatır. Mesajlar öneriye göre süzülmez
 * (sunucu yalnızca bana ait olanları yollar); hangi sohbete ait olduğuna çağıran `recommendationId` ile bakar.
 */
export function subscribeConversation(
  myId: string,
  otherId: string,
  on: {
    message: (m: ChatMessage) => void;
    /** Mesaj güncellendi (karşı taraf okudu: seenAt doldu). */
    update: (m: ChatMessage) => void;
    /** Bu kişiden yeni bir öneri geldi. */
    recommendation: () => void;
  },
): () => void {
  const table = "recommendation_messages";
  const channel = supabase
    .channel(`rec-chat:${otherId}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table }, (payload) =>
      on.message(toChatMessage(payload.new as MessageRow)),
    )
    .on("postgres_changes", { event: "UPDATE", schema: "public", table }, (payload) =>
      on.update(toChatMessage(payload.new as MessageRow)),
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "recommendations", filter: `to_user=eq.${myId}` },
      (payload) => {
        if ((payload.new as { from_user?: string }).from_user === otherId) on.recommendation();
      },
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/** Kendi kişisel tercihlerin (başkalarına kapalı sütunlar; yalnızca sahibine döner). */
export interface PrivateProfile {
  country: string | null;
  hidden_types: string[] | null;
  muted_push: string[] | null;
  hide_read_receipts: boolean | null;
  locale: string | null;
  comment_permission?: CommentPermission | null;
  is_private?: boolean | null;
}

export type CommentPermission = "everyone" | "followers";

export async function getMyPrivateProfile(): Promise<PrivateProfile | null> {
  const { data, error } = await supabase.rpc("my_profile_private");
  if (error) throw error;
  return ((data as PrivateProfile[] | null) ?? [])[0] ?? null;
}

/** "Görüldü bilgisi" kapalı mı (kapalıyken başkalarının okundu bilgisini de görmezsin). */
export async function getHideReadReceipts(): Promise<boolean> {
  const p = await getMyPrivateProfile().catch(() => null);
  return p?.hide_read_receipts === true;
}

/** Kimler yorum yazabilir: herkes ya da yalnızca takipçilerin (eleştiri cevapları dahil). */
export async function setCommentPermission(value: CommentPermission) {
  const { error } = await supabase.rpc("set_comment_permission", { p_value: value });
  if (error) throw error;
}

/** Bu kişinin içeriğine yorum yazabilir misin (sahibi "yalnızca takipçilerim" dediyse ve takip etmiyorsan hayır). */
export async function canCommentOn(ownerId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("can_comment_on", { p_owner: ownerId });
  if (error) return true; // sunucu yine denetler
  return data === true;
}

export async function setHideReadReceipts(hide: boolean) {
  const { error } = await supabase.rpc("set_hide_read_receipts", { p_hide: hide });
  if (error) throw error;
}
