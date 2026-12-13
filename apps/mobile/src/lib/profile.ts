import type { LibraryStatus, MediaType } from "@momenta/shared";
import { File } from "expo-file-system";

import { FunctionsHttpError } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";

export interface LibraryStatRow {
  type: MediaType;
  status: LibraryStatus;
  owned: boolean;
  items: number;
  playtime_minutes: number;
}

export async function getLibraryStats(userId: string): Promise<LibraryStatRow[]> {
  const { data, error } = await supabase.rpc("library_stats", { p_user_id: userId });
  if (error) throw error;
  return (data as LibraryStatRow[]) ?? [];
}

export interface ActivityItem {
  kind: "library" | "review";
  at: string;
  status?: LibraryStatus;
  rating?: number | null;
  body?: string;
  media: { id: string; type: MediaType; title: string; posterUrl: string | null };
}

/** Son kütüphane değişiklikleri ve yorumlar, tarihe göre karışık. */
export async function getRecentActivity(userId: string, limit = 8): Promise<ActivityItem[]> {
  type Media = { id: string; type: MediaType; title: string; poster_url: string | null } | null;
  const [lib, rev] = await Promise.all([
    supabase
      .from("user_library")
      .select("status, rating, updated_at, source, media_items(id, type, title:title_l, poster_url:poster_l)")
      .eq("user_id", userId)
      // Steam'den toplu gelen kayıtlar akışı doldurmasın; yalnızca kullanıcının kendi işlemleri.
      .eq("source", "manual")
      .order("updated_at", { ascending: false })
      .limit(limit)
      .returns<{ status: LibraryStatus; rating: number | null; updated_at: string; media_items: Media }[]>(),
    supabase
      .from("reviews")
      .select("body, created_at, media_items(id, type, title:title_l, poster_url:poster_l)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit)
      .returns<{ body: string; created_at: string; media_items: Media }[]>(),
  ]);

  const toMedia = (m: NonNullable<Media>) => ({ id: m.id, type: m.type, title: m.title, posterUrl: m.poster_url });
  const items: ActivityItem[] = [
    ...(lib.data ?? [])
      .filter((r) => r.media_items)
      .map((r) => ({
        kind: "library" as const,
        at: r.updated_at,
        status: r.status,
        rating: r.rating,
        media: toMedia(r.media_items!),
      })),
    ...(rev.data ?? [])
      .filter((r) => r.media_items)
      .map((r) => ({ kind: "review" as const, at: r.created_at, body: r.body, media: toMedia(r.media_items!) })),
  ];
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}

export async function updateProfile(
  userId: string,
  fields: { display_name?: string | null; avatar_url?: string | null },
) {
  const { error } = await supabase.from("profiles").update(fields).eq("id", userId);
  if (error) throw error;
}

/** Seçilen görseli avatars/<userId>/ altına yükler ve herkese açık adresini döner. */
export async function uploadAvatar(userId: string, uri: string, mimeType: string): Promise<string> {
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/avatar-${Date.now()}.${ext}`;
  const bytes = await new File(uri).bytes();
  const { error } = await supabase.storage.from("avatars").upload(path, bytes, { contentType: mimeType });
  if (error) throw error;

  // Eski avatarları temizle (yalnızca kendi klasörü).
  const { data: files } = await supabase.storage.from("avatars").list(userId);
  const old = (files ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== path);
  if (old.length) await supabase.storage.from("avatars").remove(old);

  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}

/** Son giriş 15 dakikadan eskiyse sunucu silmeyi reddeder; kullanıcı çıkış yapıp yeniden girmeli. */
export class ReauthRequiredError extends Error {
  constructor() {
    super("reauth_required");
    this.name = "ReauthRequiredError";
  }
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke("delete-account", { body: { confirm: "SİL" } });
  if (!error) return;
  if (error instanceof FunctionsHttpError && error.context.status === 403) {
    const body = await error.context.json().catch(() => null);
    if (body?.error === "reauth_required") throw new ReauthRequiredError();
  }
  throw error;
}
