import type { TimedOverlay } from "@/components/timed-overlays";
import type { CaptionStyle } from "@/lib/meme-fx";
import type { MediaType, Meme } from "@momenta/shared";

import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

interface MemeRow {
  id: string;
  created_at: string;
  image_url: string;
  aspect: number;
  top_text: string | null;
  bottom_text: string | null;
  has_spoiler: boolean;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  media_id: string | null;
  media_type: MediaType | null;
  media_title: string | null;
  like_count: number;
  liked_by_me: boolean;
  comment_count: number;
  scene: string | null;
  is_clip: boolean;
}

const toMeme = (r: MemeRow): Meme => ({
  id: r.id,
  createdAt: r.created_at,
  imageUrl: r.image_url,
  aspect: r.aspect,
  topText: r.top_text,
  bottomText: r.bottom_text,
  hasSpoiler: r.has_spoiler,
  user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
  media: r.media_id && r.media_type ? { id: r.media_id, type: r.media_type, title: r.media_title ?? "" } : null,
  likeCount: r.like_count,
  likedByMe: r.liked_by_me,
  commentCount: r.comment_count ?? 0,
  scene: r.scene ?? null,
  isClip: !!r.is_clip,
});

/** Görsel memeler "anlık", videolu olanlar "kesit". */
export type MemeKind = "still" | "clip";

type MemeWords = { one: string; many: string; acc: string; lower: string; lowerMany: string };

const memeWords = (kind: MemeKind): MemeWords => ({
  one: t(`memes.${kind}One`),
  many: t(`memes.${kind}Many`),
  acc: t(`memes.${kind}Acc`),
  lower: t(`memes.${kind}Lower`),
  lowerMany: t(`memes.${kind}LowerMany`),
});

/** Dil değişince doğru metin gelsin diye değerler okunurken (getter) hesaplanır. */
export const MEME_WORDS: Record<MemeKind, MemeWords> = {
  get still() {
    return memeWords("still");
  },
  get clip() {
    return memeWords("clip");
  },
};

/** "5 anlık" / "5 moments". */
export const memeCountLabel = (kind: MemeKind, count: number) => t(`memes.${kind}Count`, { count });

export const memeKind = (m: { isClip?: boolean }): MemeKind => (m.isClip ? "clip" : "still");

/** `popular`: beğeni + yorum çok olan önce (içerik sayfası, sohbet seçici); yoksa en yeni önce. */
export async function getMemes(
  filter: { mediaId?: string; userId?: string; popular?: boolean; query?: string; scene?: string; kind?: MemeKind },
  before?: string,
): Promise<Meme[]> {
  const { data, error } = await supabase.rpc("meme_summaries", {
    p_popular: filter.popular ?? false,
    p_query: filter.query?.trim() || null,
    p_media: filter.mediaId ?? null,
    p_user: filter.userId ?? null,
    p_before: before ?? null,
    p_limit: 30,
    ...(filter.scene ? { p_scene: filter.scene } : {}),
    ...(filter.kind ? { p_kind: filter.kind } : {}),
  });
  if (error) throw error;
  return ((data as MemeRow[]) ?? []).map(toMeme);
}

export async function getMeme(id: string): Promise<Meme | null> {
  const { data, error } = await supabase.rpc("meme_summaries", { p_meme: id, p_limit: 1 });
  if (error) throw error;
  const row = (data as MemeRow[] | null)?.[0];
  return row ? toMeme(row) : null;
}

export interface MemeImageChoice {
  url: string;
  aspect: number;
  /** Spoiler olabilecek sahnenin karesi (Reels sahneleri). */
  spoiler?: boolean;
}

/** Sahne dublajı için içeriğin YouTube videoları (önce sahne kesitleri). */
export interface MemeVideoChoice {
  key: string;
  kind: "clip" | "trailer" | "featurette";
  name: string;
  /** Fragmanın dili ve Türkçede dublaj / altyazılı (dil seçeneği etiketi için). */
  lang?: string | null;
  variant?: "dub" | "sub" | null;
  /** Dikey video (Shorts): editörde kırpılmaz. */
  vertical?: boolean;
  /** Spoiler içerebilecek sahne (Reels sahneleri): paylaşırken spoiler işareti açılır. */
  spoiler?: boolean;
}

/** Meme yapıcı için içeriğin sahne kareleri, arka planı ve posteri. */
export async function getMediaImages(
  mediaId: string,
): Promise<{ images: MemeImageChoice[]; videos: MemeVideoChoice[] }> {
  const { data, error } = await supabase.functions.invoke<{ images: MemeImageChoice[]; videos?: MemeVideoChoice[] }>(
    "media-images",
    { body: { mediaId } },
  );
  if (error || !data) throw new Error(t("memes.imagesFailed"));
  return { images: data.images, videos: data.videos ?? [] };
}

/** Galeriden seçilen resim / GIF'i memes/<userId>/ altına yükler, herkese açık adresini döner. */
export async function uploadMemeImage(userId: string, uri: string, mimeType: string): Promise<string> {
  const { File } = await import("expo-file-system");
  const ext =
    mimeType === "image/gif" ? "gif" : mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("memes");
  const { error } = await bucket.upload(path, bytes, { contentType: mimeType });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}

export async function createMeme(input: {
  /** Boşsa "Sizden gelenler"de bağımsız GIF / meme. */
  mediaId: string | null;
  imageUrl: string;
  aspect: number;
  topText: string;
  bottomText: string;
  hasSpoiler: boolean;
  /** Seslendirme (yüklenmiş adres, efekt hızı, süre). */
  audio?: { url: string; rate: number; ms: number } | null;
  /** Sahne dublajı: YouTube kesiti. */
  clip?: { youtubeId: string; start: number; end: number } | null;
  /** Kesitte videonun kendi sesi açık kalsın mı. */
  clipSound?: boolean;
  /** Kesit yazı şeridinin görünümü (varsayılandan farklıysa). */
  captionStyle?: CaptionStyle | null;
  /** Kendi videonu dublajla: yüklenmiş video ve denetim kareleri. */
  video?: { url: string; frames: string[] } | null;
  /** Zamanlı yazı / çıkartmalar (videolu memede, Üretici). */
  overlays?: TimedOverlay[] | null;
  /** Kaynak sahne (gruplamak için): TMDB karesinin adresi, "yt:<id>:<sn>" ya da yüklenen görselin adresi. */
  scene?: string | null;
}): Promise<string> {
  const { data, error } = await supabase
    .from("memes")
    .insert({
      audio_url: input.audio?.url ?? null,
      scene: input.scene ?? null,
      clip_youtube_id: input.clip?.youtubeId ?? null,
      video_url: input.video?.url ?? null,
      ...(input.overlays?.length ? { overlays: input.overlays } : {}),
      video_frames: input.video?.frames ?? null,
      clip_start: input.clip ? Math.round(input.clip.start * 100) / 100 : null,
      clip_end: input.clip ? Math.round(input.clip.end * 100) / 100 : null,
      ...(input.clip ? { clip_original_sound: input.clipSound ?? !input.audio } : {}),
      ...(input.clip && input.captionStyle ? { caption_style: input.captionStyle } : {}),
      audio_rate: input.audio?.rate ?? 1,
      audio_ms: input.audio ? Math.round(Math.min(20000, Math.max(300, input.audio.ms))) : null,
      media_id: input.mediaId,
      image_url: input.imageUrl,
      aspect: Math.min(3, Math.max(0.3, input.aspect)),
      top_text: input.topText.trim() || null,
      bottom_text: input.bottomText.trim() || null,
      has_spoiler: input.hasSpoiler,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function setMemeLike(memeId: string, liked: boolean) {
  const { error } = liked
    ? await supabase.from("meme_likes").insert({ meme_id: memeId })
    : await supabase.from("meme_likes").delete().eq("meme_id", memeId);
  if (error && error.code !== "23505") throw error;
}

export async function deleteMeme(memeId: string) {
  const { error } = await supabase.from("memes").delete().eq("id", memeId);
  if (error) throw error;
}

export interface StarredMeme {
  id: string;
  imageUrl: string;
  aspect: number;
  topText: string | null;
  bottomText: string | null;
  mediaTitle: string;
}

/** Yıldızladığın memeler (sohbette GIF seçicide). */
export async function getStarredMemes(): Promise<StarredMeme[]> {
  const { data, error } = await supabase.rpc("my_starred_memes", { p_limit: 60 });
  if (error) throw error;
  type Row = {
    id: string;
    image_url: string;
    aspect: number;
    top_text: string | null;
    bottom_text: string | null;
    media_title: string;
  };
  return ((data as Row[]) ?? []).map((r) => ({
    id: r.id,
    imageUrl: r.image_url,
    aspect: r.aspect,
    topText: r.top_text,
    bottomText: r.bottom_text,
    mediaTitle: r.media_title,
  }));
}

export async function isMemeStarred(memeId: string): Promise<boolean> {
  const { data } = await supabase.from("meme_stars").select("meme_id").eq("meme_id", memeId).maybeSingle();
  return !!data;
}

export async function setMemeStar(memeId: string, starred: boolean) {
  const { error } = starred
    ? await supabase.from("meme_stars").insert({ meme_id: memeId })
    : await supabase.from("meme_stars").delete().eq("meme_id", memeId);
  if (error && error.code !== "23505") throw error;
}

/** Memelerin kaynak sahneleri (katmanlı memeler ayrı dosya olduğu için gruplama buna göre). */
export async function getMemeScenes(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data } = await supabase.from("memes").select("id, scene").in("id", ids);
  return new Map(
    ((data as { id: string; scene: string | null }[]) ?? []).filter((r) => r.scene).map((r) => [r.id, r.scene!]),
  );
}
