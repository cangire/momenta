import type {
  ChatGif,
  CommunityComment,
  MemeImage,
  Creation,
  CreationKind,
  LibraryStatus,
  MediaType,
  UserSummary,
} from "@momenta/shared";

import { dateLocale, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

interface CreationRow {
  id: string;
  created_at: string;
  kind: CreationKind;
  title: string;
  description: string;
  body: string | null;
  cover_url: string | null;
  link_url: string | null;
  has_spoiler: boolean;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  like_count: number;
  liked_by_me: boolean;
  comment_count: number;
  critique_count: number;
  release_date: string | null;
  media_id: string | null;
  my_status: LibraryStatus | null;
}

const toCreation = (r: CreationRow): Creation => ({
  id: r.id,
  createdAt: r.created_at,
  kind: r.kind,
  title: r.title,
  description: r.description,
  body: r.body,
  coverUrl: r.cover_url,
  linkUrl: r.link_url,
  hasSpoiler: r.has_spoiler,
  user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
  likeCount: r.like_count,
  likedByMe: r.liked_by_me,
  commentCount: r.comment_count,
  critiqueCount: r.critique_count,
  releaseDate: r.release_date,
  mediaId: r.media_id,
  myStatus: r.my_status,
});

export async function getCreations(
  filter: { kind?: CreationKind; userId?: string; query?: string } = {},
  before?: string,
) {
  const { data, error } = await supabase.rpc("creation_summaries", {
    p_query: filter.query?.trim() || null,
    p_kind: filter.kind ?? null,
    p_user: filter.userId ?? null,
    p_before: before ?? null,
    p_limit: 30,
  });
  if (error) throw error;
  return ((data as CreationRow[]) ?? []).map(toCreation);
}

export async function getCreation(id: string): Promise<Creation | null> {
  const { data, error } = await supabase.rpc("creation_summaries", { p_creation: id, p_limit: 1 });
  if (error) throw error;
  const row = (data as CreationRow[] | null)?.[0];
  return row ? toCreation(row) : null;
}

/** Sunucu fonksiyonu hata mesajını (ör. dil denetimi gerekçesi) okunur biçimde döndürür. */
export async function invokeCommunity<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>("community", { body });
  if (error) {
    let message = t("communityLib.sendFailed");
    try {
      const ctx = (error as { context?: Response }).context;
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      // varsayılan mesaj
    }
    throw new Error(message);
  }
  return data as T;
}

export async function publishCreation(
  input: {
    kind: CreationKind;
    title: string;
    description: string;
    body: string;
    coverUrl: string | null;
    linkUrl: string;
    hasSpoiler: boolean;
    /** YYYY-AA-GG ya da boş. */
    releaseDate: string;
  } & CreationExtrasInput,
): Promise<string> {
  const res = await invokeCommunity<{ id: string }>({ action: "publish", ...input });
  return res.id;
}

export async function uploadCreationImage(userId: string, uri: string, mimeType: string): Promise<string> {
  const { File } = await import("expo-file-system");
  const ext =
    mimeType === "image/gif" ? "gif" : mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("creations");
  const { error } = await bucket.upload(path, bytes, { contentType: mimeType });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}

export async function setCreationLike(id: string, liked: boolean) {
  const { error } = liked
    ? await supabase.from("creation_likes").insert({ creation_id: id })
    : await supabase.from("creation_likes").delete().eq("creation_id", id);
  if (error && error.code !== "23505") throw error;
}

/** Profile sabitlenen eser (yoksa null). */
export async function getPinnedCreation(userId: string): Promise<string | null> {
  const { data } = await supabase.from("profiles").select("pinned_creation_id").eq("id", userId).maybeSingle();
  return (data as { pinned_creation_id?: string | null } | null)?.pinned_creation_id ?? null;
}

export async function setPinnedCreation(userId: string, creationId: string | null) {
  const { error } = await supabase.from("profiles").update({ pinned_creation_id: creationId }).eq("id", userId);
  if (error) throw error;
}

export async function deleteCreation(id: string) {
  const { error } = await supabase.from("creations").delete().eq("id", id);
  if (error) throw error;
}

export async function getComments(targetType: CommentTarget, targetId: string): Promise<CommunityComment[]> {
  const { data, error } = await supabase.rpc("comment_list", { p_type: targetType, p_target: targetId });
  if (error) throw error;
  type Row = {
    id: string;
    created_at: string;
    body: string;
    is_critique: boolean;
    user_id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    parent_id?: string | null;
    like_count?: number | null;
    liked_by_me?: boolean | null;
    gif?: ChatGif | null;
    meme_id?: string | null;
    meme?: (MemeImage & { hasSpoiler: boolean }) | null;
  };
  return ((data as Row[]) ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    body: r.body,
    isCritique: r.is_critique,
    user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
    parentId: r.parent_id ?? null,
    likeCount: Number(r.like_count ?? 0),
    likedByMe: !!r.liked_by_me,
    gif: r.gif ?? null,
    meme: r.meme ?? null,
    memeGone: !!r.meme_id && !r.meme,
  }));
}

export async function setCommentLike(id: string, on: boolean) {
  const { error } = await supabase.rpc("set_comment_like", { p_comment: id, p_on: on });
  if (error) throw error;
}

export async function postComment(
  targetType: CommentTarget,
  targetId: string,
  body: string,
  isCritique: boolean,
  parentId?: string | null,
  attach?: { gif?: ChatGif; memeId?: string } | null,
  episode?: EpisodeRef,
): Promise<void> {
  await invokeCommunity({
    action: "comment",
    targetType,
    targetId,
    body,
    isCritique,
    parentId: parentId ?? null,
    ...(attach?.gif ? { gif: attach.gif } : attach?.memeId ? { memeId: attach.memeId } : {}),
    ...(episode ? { episode } : {}),
  });
}

export async function deleteComment(id: string) {
  const { error } = await supabase.from("comments").delete().eq("id", id);
  if (error) throw error;
}

export type CommentTarget = "creation" | "meme" | "library" | "post" | "episode";

/** Bölüm yorumunun yeri (hedef kimliği sunucuda bundan türetilir). */
export interface EpisodeRef {
  mediaId: string;
  season: number;
  episode: number;
}

/** Akıştan gönderi: metin, isteğe bağlı içerik ve spoiler işareti (dil denetiminden geçer). */
export async function createPost(input: {
  body: string;
  mediaId: string | null;
  hasSpoiler: boolean;
  followersOnly?: boolean;
}): Promise<string> {
  const res = await invokeCommunity<{ id: string }>({ action: "post", ...input });
  return res.id;
}

export async function deletePost(id: string) {
  const { error } = await supabase.from("posts").delete().eq("id", id);
  if (error) throw error;
}

export interface PostDetail {
  id: string;
  body: string;
  hasSpoiler: boolean;
  createdAt: string;
  user: UserSummary;
  media: { id: string; type: MediaType; title: string; posterUrl: string | null } | null;
  commentCount: number;
  /** Bakan bağlı içeriği bitirdi mi (bitirmediyse spoiler'lı metin ve yorumlar kapalı gelir). */
  viewerDone: boolean;
}

export async function getPost(id: string): Promise<PostDetail | null> {
  const { data, error } = await supabase.rpc("post_detail", { p_id: id });
  if (error) throw error;
  type Row = {
    id: string;
    body: string;
    has_spoiler: boolean;
    created_at: string;
    user_id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    media_id: string | null;
    media_type: MediaType | null;
    media_title: string | null;
    poster_url: string | null;
    comment_count: number;
    viewer_done: boolean;
  };
  const r = ((data as Row[]) ?? [])[0];
  if (!r) return null;
  return {
    id: r.id,
    body: r.body,
    hasSpoiler: r.has_spoiler,
    createdAt: r.created_at,
    user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
    media:
      r.media_id && r.media_type
        ? { id: r.media_id, type: r.media_type, title: r.media_title ?? "", posterUrl: r.poster_url }
        : null,
    commentCount: Number(r.comment_count),
    viewerDone: r.viewer_done,
  };
}

/** Akıştaki kütüphane hareketi ("izlemeye başladı", "bitirdi"): yorum sayfası için. */
export interface LibraryActivity {
  id: string;
  status: LibraryStatus;
  rating: number | null;
  progress: { season: number | null; episode: number | null };
  updatedAt: string;
  user: UserSummary;
  media: { id: string; type: MediaType; title: string; posterUrl: string | null };
  commentCount: number;
  /** Bakan içeriği bitirdi mi (bitirmediyse yorumlar spoiler uyarısıyla kapalı). */
  viewerDone: boolean;
}

export async function getLibraryActivity(userId: string, mediaId: string): Promise<LibraryActivity | null> {
  const { data, error } = await supabase.rpc("library_activity", { p_user: userId, p_media: mediaId });
  if (error) throw error;
  type Row = {
    id: string;
    status: LibraryStatus;
    rating: number | null;
    progress_season: number | null;
    progress_episode: number | null;
    updated_at: string;
    user_id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    media_id: string;
    media_type: MediaType;
    media_title: string;
    poster_url: string | null;
    comment_count: number;
    viewer_done: boolean;
  };
  const r = ((data as Row[]) ?? [])[0];
  if (!r) return null;
  return {
    id: r.id,
    status: r.status,
    rating: r.rating,
    progress: { season: r.progress_season, episode: r.progress_episode },
    updatedAt: r.updated_at,
    user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
    media: { id: r.media_id, type: r.media_type, title: r.media_title, posterUrl: r.poster_url },
    commentCount: Number(r.comment_count),
    viewerDone: r.viewer_done,
  };
}

/** Akış kartlarındaki yorum sayıları: anahtar "kullanıcı:içerik". */
export async function getLibraryCommentCounts(
  pairs: { userId: string; mediaId: string }[],
): Promise<Map<string, number>> {
  if (!pairs.length) return new Map();
  const { data } = await supabase.rpc("library_comment_counts", {
    p_users: pairs.map((p) => p.userId),
    p_media: pairs.map((p) => p.mediaId),
  });
  return new Map(
    ((data as { user_id: string; media_id: string; n: number }[]) ?? []).map((r) => [
      `${r.user_id}:${r.media_id}`,
      Number(r.n),
    ]),
  );
}

// Akış kartları sayılarını tek tek ister; aynı anda gelen istekler tek RPC'de toplanır.
let pending: { userId: string; mediaId: string; resolve: (n: number) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function libraryCommentCount(userId: string, mediaId: string): Promise<number> {
  return new Promise((resolve) => {
    pending.push({ userId, mediaId, resolve });
    if (timer) return;
    timer = setTimeout(async () => {
      const batch = pending;
      pending = [];
      timer = null;
      const counts = await getLibraryCommentCounts(batch).catch(() => new Map<string, number>());
      batch.forEach((b) => b.resolve(counts.get(`${b.userId}:${b.mediaId}`) ?? 0));
    }, 40);
  });
}

/** "12.03.2027" → "2027-03-12"; boşsa "", geçersizse null. */
export function parseTrDate(text: string): string | null {
  const t = text.trim();
  if (!t) return "";
  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
  if (!match) return null;
  const [, d, mo, y] = match;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const date = new Date(`${iso}T12:00:00`);
  return Number.isNaN(date.getTime()) || date.getDate() !== Number(d) ? null : iso;
}

/** "2027-03-12" → "12 Mart 2027". */
export function formatTrDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export const isUpcoming = (iso: string | null) => !!iso && iso >= new Date().toISOString().slice(0, 10);

/** Kendi eserini düzenle (dil denetiminden geçer). */
export async function updateCreation(
  id: string,
  input: {
    kind: CreationKind;
    title: string;
    description: string;
    body: string;
    coverUrl: string | null;
    linkUrl: string;
    hasSpoiler: boolean;
    releaseDate: string;
  } & CreationExtrasInput,
): Promise<void> {
  await invokeCommunity({ action: "update", id, ...input });
}

/** Kendi memenin yazısını düzenle (dil denetiminden geçer). */
/** `mediaId`: verilirse memenin bağlı olduğu içerik değişir (null: bağlantıyı kaldır). */
export async function updateMeme(
  id: string,
  topText: string,
  bottomText: string,
  hasSpoiler: boolean,
  mediaId?: string | null,
) {
  await invokeCommunity({ action: "updateMeme", id, topText, bottomText, hasSpoiler, mediaId });
}

/** "2027-03-12" → "12.03.2027" (düzenleme formu için). */
export function isoToTr(iso: string | null): string {
  if (!iso) return "";
  const [y, mo, d] = iso.split("-");
  return `${d}.${mo}.${y}`;
}

// ---------------------------------------------------------------------------
// Zengin eser sayfası ve güncellemeler

export interface CreationCredit {
  name: string;
  role: string;
}

export interface CreationLink {
  url: string;
  label: string;
}

/** Galeri (en fazla 6), fragman / video (YouTube, Vimeo), ekip (en fazla 20), ek bağlantılar (en fazla 5). */
export interface CreationExtras {
  gallery: string[];
  videoUrl: string | null;
  credits: CreationCredit[];
  links: CreationLink[];
}

export type CreationExtrasInput = Partial<{
  gallery: string[];
  videoUrl: string;
  credits: CreationCredit[];
  links: CreationLink[];
}>;

export async function getCreationExtras(id: string): Promise<CreationExtras> {
  const { data } = await supabase
    .from("creations")
    .select("gallery_urls, video_url, credits, extra_links")
    .eq("id", id)
    .maybeSingle();
  return {
    gallery: (data?.gallery_urls as string[] | null) ?? [],
    videoUrl: (data?.video_url as string | null) ?? null,
    credits: (data?.credits as CreationCredit[] | null) ?? [],
    links: (data?.extra_links as CreationLink[] | null) ?? [],
  };
}

/** Bağlantının görünen adı: bilinen siteler adıyla, diğerleri alan adıyla. */
export function linkLabel(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, "");
    const known: [string, string][] = [
      ["youtube.com", "YouTube"],
      ["youtu.be", "YouTube"],
      ["vimeo.com", "Vimeo"],
      ["steampowered.com", "Steam"],
      ["itch.io", "itch.io"],
      ["spotify.com", "Spotify"],
      ["instagram.com", "Instagram"],
      ["x.com", "X"],
      ["twitter.com", "X"],
      ["tiktok.com", "TikTok"],
      ["medium.com", "Medium"],
      ["substack.com", "Substack"],
      ["soundcloud.com", "SoundCloud"],
      ["bandcamp.com", "Bandcamp"],
      ["github.com", "GitHub"],
      ["kitapyurdu.com", "Kitapyurdu"],
    ];
    return known.find(([d]) => host === d || host.endsWith(`.${d}`))?.[1] ?? host;
  } catch {
    return t("communityLib.linkFallback");
  }
}

export interface CreationUpdate {
  id: string;
  createdAt: string;
  body: string;
  linkUrl: string | null;
  userId: string;
}

export async function getCreationUpdates(creationId: string): Promise<CreationUpdate[]> {
  const { data, error } = await supabase
    .from("creation_updates")
    .select("id, created_at, body, link_url, user_id")
    .eq("creation_id", creationId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    createdAt: r.created_at as string,
    body: r.body as string,
    linkUrl: (r.link_url as string | null) ?? null,
    userId: r.user_id as string,
  }));
}

/** Güncelleme paylaş (dil denetiminden geçer); kütüphanesine ekleyenlere ve beğenenlere bildirim gider. */
export async function postCreationUpdate(creationId: string, body: string, linkUrl: string): Promise<number> {
  const res = await invokeCommunity<{ notified: number }>({ action: "postUpdate", creationId, body, linkUrl });
  return res.notified ?? 0;
}

export async function deleteCreationUpdate(id: string) {
  const { error } = await supabase.from("creation_updates").delete().eq("id", id);
  if (error) throw error;
}
