import type { LibraryEntry, LibraryItem, LibraryStatus, MediaType } from "@momenta/shared";

import { refreshCalendarFor } from "@/lib/calendar";
import { supabase } from "@/lib/supabase";

/** Kullanıcının bu içerik için kütüphane kaydı (yoksa null). */
export async function getLibraryEntry(userId: string, mediaId: string): Promise<LibraryEntry | null> {
  const { data, error } = await supabase
    .from("user_library")
    .select("status, rating, owned, owned_platform, updated_at, progress_season, progress_episode")
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        status: data.status,
        rating: data.rating,
        owned: data.owned,
        ownedPlatform: data.owned_platform,
        updatedAt: data.updated_at,
        progress: data.progress_season ? { season: data.progress_season, episode: data.progress_episode ?? 0 } : null,
      }
    : null;
}

/** Kaydı oluşturur ya da günceller. */
export async function saveLibraryEntry(
  userId: string,
  mediaId: string,
  entry: { status: LibraryStatus; rating: number | null; owned?: boolean; ownedPlatform?: string | null },
): Promise<void> {
  const { error } = await supabase.from("user_library").upsert({
    user_id: userId,
    media_id: mediaId,
    status: entry.status,
    rating: entry.rating,
    // Sahiplik verilmediyse mevcut değere dokunma.
    ...(entry.owned !== undefined ? { owned: entry.owned, owned_platform: entry.ownedPlatform ?? null } : {}),
    // Kullanıcı elle değiştirdi: Steam senkronu artık bu kaydın durumuna dokunmaz.
    source: "manual",
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  // Takvim tarihleri hemen hesaplansın (arka planda; hata olursa gece işi zaten tarar).
  if (entry.status !== "dropped") refreshCalendarFor([mediaId]).catch(() => {});
}

/**
 * Dizi / anime ilerlemesini yazar. Kayıt yoksa "izliyorum" olarak oluşturur; varsa durum yalnızca
 * verildiğinde değişir. updated_at'e dokunulmaz: her bölüm Akış'a yeni hareket olarak düşmesin.
 */
export async function saveProgress(
  userId: string,
  mediaId: string,
  progress: { season: number; episode: number },
  status?: LibraryStatus,
): Promise<void> {
  const { data: existing } = await supabase
    .from("user_library")
    .select("status")
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (!existing) {
    const { error } = await supabase.from("user_library").insert({
      user_id: userId,
      media_id: mediaId,
      status: status ?? "in_progress",
      progress_season: progress.season,
      progress_episode: progress.episode,
      source: "manual",
    });
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from("user_library")
    .update({
      progress_season: progress.season,
      progress_episode: progress.episode,
      ...(status && status !== existing.status ? { status, updated_at: new Date().toISOString() } : {}),
    })
    .eq("user_id", userId)
    .eq("media_id", mediaId);
  if (error) throw error;
}

export async function removeLibraryEntry(userId: string, mediaId: string): Promise<void> {
  const { error } = await supabase.from("user_library").delete().eq("user_id", userId).eq("media_id", mediaId);
  if (error) throw error;
}

interface LibraryRow {
  source: string;
  playtime_minutes: number | null;
  progress_season: number | null;
  progress_episode: number | null;
  owned: boolean;
  owned_platform: string | null;
  status: LibraryStatus;
  rating: number | null;
  updated_at: string;
  media_items: {
    id: string;
    type: MediaType;
    title: string;
    original_title: string | null;
    year: number | null;
    poster_url: string | null;
    genres: string[];
  } | null;
}

/** Kullanıcının tüm kütüphanesi, en son güncellenen önce. */
export async function listLibrary(userId: string): Promise<LibraryItem[]> {
  const { data, error } = await supabase
    .from("user_library")
    .select(
      "status, rating, owned, owned_platform, source, updated_at, playtime_minutes, progress_season, progress_episode, media_items(id, type, title, original_title, year, poster_url, genres)",
    )
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .returns<LibraryRow[]>();
  if (error) throw error;

  return (data ?? [])
    .filter((r) => r.media_items !== null)
    .map((r) => ({
      status: r.status,
      rating: r.rating,
      updatedAt: r.updated_at,
      owned: r.owned,
      ownedPlatform: r.owned_platform,
      playtimeMinutes: r.playtime_minutes,
      source: r.source,
      progress: r.progress_season ? { season: r.progress_season, episode: r.progress_episode ?? 0 } : null,
      media: {
        id: r.media_items!.id,
        type: r.media_items!.type,
        title: r.media_items!.title,
        originalTitle: r.media_items!.original_title,
        year: r.media_items!.year,
        posterUrl: r.media_items!.poster_url,
        genres: r.media_items!.genres,
      },
    }));
}

/**
 * Birden çok içeriği tek seferde kütüphaneye ekler ya da günceller (Toplu ekle ekranı).
 * Puan gönderilmediği için mevcut puanlar korunur; durum ve sahiplik seçilene göre yazılır.
 */
export async function saveLibraryEntries(
  userId: string,
  mediaIds: string[],
  entry: { status: LibraryStatus; owned: boolean; ownedPlatform: string | null },
): Promise<void> {
  if (mediaIds.length === 0) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from("user_library").upsert(
    mediaIds.map((media_id) => ({
      user_id: userId,
      media_id,
      status: entry.status,
      owned: entry.owned,
      owned_platform: entry.owned ? entry.ownedPlatform : null,
      source: "manual",
      updated_at: now,
    })),
  );
  if (error) throw error;
}

/**
 * Toplu içe aktarma (Spotify, YouTube Music, Netflix, Letterboxd…). Yeni kayıtlar "import" kaynağıyla eklenir;
 * kütüphanede olanların yalnızca durumu ve (verildiyse) puanı güncellenir — kaynak ve zaman korunur, Akış dolmaz.
 */
export async function importLibraryEntries(
  entries: { mediaId: string; status: LibraryStatus; rating?: number | null }[],
): Promise<void> {
  for (let i = 0; i < entries.length; i += 200) {
    const { error } = await supabase.rpc("import_library", {
      p_items: entries
        .slice(i, i + 200)
        .map((e) => ({ media_id: e.mediaId, status: e.status, rating: e.rating ?? null })),
    });
    if (error) throw error;
  }
}
