import type { ListEntry, ListSummary, MediaType, SearchResult } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

interface SummaryRow {
  id: string;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  title: string;
  description: string | null;
  is_public: boolean;
  updated_at: string;
  item_count: number;
  like_count: number;
  liked_by_me: boolean;
  covers: string[] | null;
  types: MediaType[] | null;
}

const toSummary = (r: SummaryRow): ListSummary => ({
  id: r.id,
  owner: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
  title: r.title,
  description: r.description,
  isPublic: r.is_public,
  updatedAt: r.updated_at,
  itemCount: r.item_count,
  likeCount: r.like_count,
  likedByMe: r.liked_by_me,
  covers: r.covers ?? [],
  types: r.types ?? [],
});

/** Bir kullanıcının görebildiğim listeleri (kendiminkilerde gizliler de). */
export async function getUserLists(userId: string): Promise<ListSummary[]> {
  const { data, error } = await supabase.rpc("list_summaries", { p_user: userId, p_list: null });
  if (error) throw error;
  return ((data as SummaryRow[]) ?? []).map(toSummary);
}

export async function getList(listId: string): Promise<{ summary: ListSummary; entries: ListEntry[] } | null> {
  const [{ data: sum, error }, { data: items, error: iErr }] = await Promise.all([
    supabase.rpc("list_summaries", { p_user: null, p_list: listId }),
    supabase
      .from("list_items")
      .select(
        "position, note, media:media_items(id, type, title:title_l, original_title, year, poster_url:poster_l, genres, metadata)",
      )
      .eq("list_id", listId)
      .order("position"),
  ]);
  if (error) throw error;
  if (iErr) throw iErr;
  const row = (sum as SummaryRow[] | null)?.[0];
  if (!row) return null;
  type MediaRow = {
    id: string;
    type: MediaType;
    title: string;
    original_title: string | null;
    year: number | null;
    poster_url: string | null;
    genres: string[] | null;
    metadata: Record<string, unknown> | null;
  };
  const entries = (items ?? []).flatMap((i) => {
    const m = (Array.isArray(i.media) ? i.media[0] : i.media) as MediaRow | null;
    if (!m) return [];
    const media: SearchResult = {
      id: m.id,
      type: m.type,
      title: m.title,
      originalTitle: m.original_title,
      year: m.year,
      posterUrl: m.poster_url,
      genres: m.genres ?? [],
      voteAverage: typeof m.metadata?.vote_average === "number" ? m.metadata.vote_average : null,
      voteCount: typeof m.metadata?.vote_count === "number" ? m.metadata.vote_count : 0,
    };
    const kind = m.type === "music" ? m.metadata?.music_kind : null;
    const musicKind: ListEntry["musicKind"] = kind === "track" || kind === "album" ? kind : undefined;
    return [{ media, position: i.position, note: i.note, ...(musicKind ? { musicKind } : {}) }];
  });
  return { summary: toSummary(row), entries };
}

export async function createList(input: { title: string; description: string; isPublic: boolean }): Promise<string> {
  const { data, error } = await supabase
    .from("lists")
    .insert({ title: input.title.trim(), description: input.description.trim() || null, is_public: input.isPublic })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function updateList(id: string, input: { title: string; description: string; isPublic: boolean }) {
  const { error } = await supabase
    .from("lists")
    .update({
      title: input.title.trim(),
      description: input.description.trim() || null,
      is_public: input.isPublic,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteList(id: string) {
  const { error } = await supabase.from("lists").delete().eq("id", id);
  if (error) throw error;
}

/** Listenin sonuna ekler. */
export async function addToList(listId: string, mediaId: string) {
  const { data } = await supabase
    .from("list_items")
    .select("position")
    .eq("list_id", listId)
    .order("position", { ascending: false })
    .limit(1);
  const next = ((data?.[0]?.position as number | undefined) ?? -1) + 1;
  const { error } = await supabase.from("list_items").insert({ list_id: listId, media_id: mediaId, position: next });
  if (error && error.code !== "23505") throw error;
}

/** Birden çok içeriği verilen sırayla sona ekler; zaten listede olanlar atlanır. */
export async function addManyToList(listId: string, mediaIds: string[]) {
  if (mediaIds.length === 0) return;
  const { data, error: readError } = await supabase
    .from("list_items")
    .select("position")
    .eq("list_id", listId)
    .order("position", { ascending: false })
    .limit(1);
  if (readError) throw readError;
  const next = ((data?.[0]?.position as number | undefined) ?? -1) + 1;
  const { error } = await supabase.from("list_items").upsert(
    mediaIds.map((id, i) => ({ list_id: listId, media_id: id, position: next + i })),
    { onConflict: "list_id,media_id", ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function removeFromList(listId: string, mediaId: string) {
  const { error } = await supabase.from("list_items").delete().eq("list_id", listId).eq("media_id", mediaId);
  if (error) throw error;
}

export async function setItemNote(listId: string, mediaId: string, note: string) {
  const { error } = await supabase
    .from("list_items")
    .update({ note: note.trim() || null })
    .eq("list_id", listId)
    .eq("media_id", mediaId);
  if (error) throw error;
}

/** Sıralamayı baştan yazar (yukarı/aşağı taşıma sonrası). */
export async function saveOrder(listId: string, mediaIds: string[]) {
  const results = await Promise.all(
    mediaIds.map((media_id, position) =>
      supabase.from("list_items").update({ position }).eq("list_id", listId).eq("media_id", media_id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Bu içeriğin hangi listelerimde olduğu (listeye ekle penceresi için). */
export async function myListsWith(mediaId: string, myId: string): Promise<Set<string>> {
  const { data } = await supabase
    .from("list_items")
    .select("list_id, lists!inner(user_id)")
    .eq("media_id", mediaId)
    .eq("lists.user_id", myId);
  return new Set((data ?? []).map((r) => r.list_id as string));
}

export async function setLiked(listId: string, myId: string, liked: boolean) {
  const { error } = liked
    ? await supabase.from("list_likes").insert({ list_id: listId })
    : await supabase.from("list_likes").delete().eq("list_id", listId).eq("user_id", myId);
  if (error && error.code !== "23505") throw error;
}

/** Kapak fotoğrafını list-covers/<userId>/ altına yükler, listeye yazar; eski kapakları siler. */
export async function uploadListCover(userId: string, listId: string, uri: string, mimeType: string): Promise<string> {
  const { File } = await import("expo-file-system");
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${listId}-${Date.now()}.${ext}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("list-covers");
  const { error } = await bucket.upload(path, bytes, { contentType: mimeType });
  if (error) throw error;
  const url = bucket.getPublicUrl(path).data.publicUrl;
  const { error: uErr } = await supabase.from("lists").update({ cover_url: url }).eq("id", listId);
  if (uErr) throw uErr;
  await removeOldCovers(userId, listId, path);
  return url;
}

export async function removeListCover(userId: string, listId: string) {
  const { error } = await supabase.from("lists").update({ cover_url: null }).eq("id", listId);
  if (error) throw error;
  await removeOldCovers(userId, listId, null);
}

async function removeOldCovers(userId: string, listId: string, keep: string | null) {
  const bucket = supabase.storage.from("list-covers");
  const { data } = await bucket.list(userId, { search: listId });
  const old = (data ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== keep && p.includes(listId));
  if (old.length) await bucket.remove(old);
}

export async function getListCoverUrl(listId: string): Promise<string | null> {
  const { data } = await supabase.from("lists").select("cover_url").eq("id", listId).maybeSingle();
  return (data?.cover_url as string | null) ?? null;
}

/** Listeyi kişilerle paylaş (gizli listeler de görünür olur), isteğe bağlı mesajla; kişilere bildirim gider. */
export async function shareList(listId: string, userIds: string[], message: string): Promise<number> {
  const { data, error } = await supabase.rpc("share_list", {
    p_list: listId,
    p_users: userIds,
    p_message: message.trim() || null,
  });
  if (error) throw new Error(error.message);
  return (data as number) ?? 0;
}

export async function getListSharedWith(
  listId: string,
): Promise<{ id: string; username: string; displayName: string | null; avatarUrl: string | null }[]> {
  const { data, error } = await supabase.rpc("list_shared_with", { p_list: listId });
  if (error) throw error;
  return (
    (data as { user_id: string; username: string; display_name: string | null; avatar_url: string | null }[]) ?? []
  ).map((r) => ({ id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url }));
}

export async function unshareList(listId: string, userId: string) {
  const { error } = await supabase.from("list_shares").delete().eq("list_id", listId).eq("user_id", userId);
  if (error) throw error;
}

/** Liste sayfasının ekleri: puanım, ortalama (en az 3 puanda gelir), bendeki kopyası, kopyaysa kaynağı. */
export interface ListExtras {
  myRating: number | null;
  average: number | null;
  ratingCount: number;
  myCopy: string | null;
  source: { id: string; title: string; owner: string } | null;
}

export async function getListExtras(listId: string): Promise<ListExtras | null> {
  const { data, error } = await supabase.rpc("list_extras", { p_list: listId });
  if (error) throw error;
  const r = (
    data as
      | {
          my_rating: number | null;
          avg_rating: number | string | null;
          rating_count: number;
          my_copy: string | null;
          source_id: string | null;
          source_title: string | null;
          source_owner: string | null;
        }[]
      | null
  )?.[0];
  if (!r) return null;
  return {
    myRating: r.my_rating,
    average: r.avg_rating === null ? null : Number(r.avg_rating),
    ratingCount: r.rating_count,
    myCopy: r.my_copy,
    source: r.source_id ? { id: r.source_id, title: r.source_title ?? "", owner: r.source_owner ?? "" } : null,
  };
}

/** Başkasının listesine puan ver; `null` puanı siler. */
export async function rateList(listId: string, rating: number | null) {
  const { error } = await supabase.rpc("rate_list", { p_list: listId, p_rating: rating });
  if (error) throw error;
}

/** Başkasının listesini gizli bir liste olarak kendine aktar; daha önce aktardıysan o kopya döner. */
export async function copyList(listId: string): Promise<string> {
  const { data, error } = await supabase.rpc("copy_list", { p_list: listId });
  if (error) throw error;
  return data as string;
}

export interface LikedList {
  id: string;
  title: string;
  owner: string;
  rating: number | null;
  itemCount: number;
  covers: string[];
}

/** O yıl beğendiğin ya da 7 ve üstü puan verdiğin listeler (en çok 5). */
export async function getLikedLists(year: number): Promise<LikedList[]> {
  const { data, error } = await supabase.rpc("my_liked_lists", { p_year: year });
  if (error) throw error;
  return ((data as (Omit<LikedList, "itemCount"> & { item_count: number })[] | null) ?? []).map(
    ({ item_count, ...l }) => ({ ...l, itemCount: item_count }),
  );
}
