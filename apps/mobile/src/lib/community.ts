import type { CommunityComment, Creation, CreationKind, LibraryStatus } from "@momenta/shared";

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
async function invokeCommunity<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>("community", { body });
  if (error) {
    let message = "Gönderilemedi, tekrar dene.";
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

export async function publishCreation(input: {
  kind: CreationKind;
  title: string;
  description: string;
  body: string;
  coverUrl: string | null;
  linkUrl: string;
  hasSpoiler: boolean;
  /** YYYY-AA-GG ya da boş. */
  releaseDate: string;
}): Promise<string> {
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

export async function deleteCreation(id: string) {
  const { error } = await supabase.from("creations").delete().eq("id", id);
  if (error) throw error;
}

export async function getComments(targetType: "creation" | "meme", targetId: string): Promise<CommunityComment[]> {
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
  };
  return ((data as Row[]) ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    body: r.body,
    isCritique: r.is_critique,
    user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
  }));
}

export async function postComment(
  targetType: "creation" | "meme",
  targetId: string,
  body: string,
  isCritique: boolean,
): Promise<void> {
  await invokeCommunity({ action: "comment", targetType, targetId, body, isCritique });
}

export async function deleteComment(id: string) {
  const { error } = await supabase.from("comments").delete().eq("id", id);
  if (error) throw error;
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
  return new Date(`${iso}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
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
  },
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
