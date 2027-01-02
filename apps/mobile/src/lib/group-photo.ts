import { File } from "expo-file-system";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { logError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";

/**
 * Grup fotoğrafı. Dosya herkese açık olmayan depodadır: yalnızca üyeler, kısa süreli bağlantıyla görür. Kurucu ve
 * yöneticiler değiştirir; sunucu da denetler (20261227180000_group_photos).
 */
const BUCKET = "group-photos";
const LINK_SECONDS = 3600;
/** Süresi dolmak üzere olan bağlantı yeniden alınır. */
const RENEW_MS = 5 * 60_000;
const BATCH_MS = 40;

const links = new Map<string, { url: string; until: number }>();
let waiting = new Map<string, ((url: string | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function sign() {
  const batch = waiting;
  waiting = new Map();
  timer = null;
  const paths = [...batch.keys()];
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, LINK_SECONDS);
  if (error) logError(error, "groupPhoto.sign");
  paths.forEach((path, i) => {
    const url = data?.[i]?.signedUrl || null;
    if (url) links.set(path, { url, until: Date.now() + LINK_SECONDS * 1000 - RENEW_MS });
    batch.get(path)?.forEach((done) => done(url));
  });
}

/** Fotoğrafın bağlantısı; aynı anda istenenler (grup listesi) tek istekte alınır. Alınamazsa null. */
export function groupPhotoUrl(path: string): Promise<string | null> {
  const known = links.get(path);
  if (known && known.until > Date.now()) return Promise.resolve(known.url);
  return new Promise((done) => {
    waiting.set(path, [...(waiting.get(path) ?? []), done]);
    timer ??= setTimeout(() => void sign(), BATCH_MS);
  });
}

export function useGroupPhotoUrl(path: string | null): string | null {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void groupPhotoUrl(path).then((url) => !cancelled && setState({ path, url }));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state && state.path === path ? state.url : null;
}

/** Değişen fotoğrafın eskisini siler; silinemezse gece temizliği siler. */
async function removeFile(path: string | null | undefined) {
  if (!path) return;
  links.delete(path);
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) logError(error, "groupPhoto.remove");
}

async function save(groupId: string, value: { path?: string; mediaId?: string }) {
  const { error } = await supabase.rpc("set_group_photo", {
    p_group: groupId,
    p_path: value.path ?? null,
    p_media: value.mediaId ?? null,
  });
  if (error) throw error;
}

/** Webde seçilen dosya blob adresidir, dosya sistemiyle okunmaz. */
const readBytes = async (uri: string): Promise<Uint8Array> =>
  Platform.OS === "web" ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : new File(uri).bytes();

export async function uploadGroupPhoto(
  groupId: string,
  userId: string,
  image: { uri: string; mimeType: string },
  old?: string | null,
) {
  const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
  const path = `${groupId}/${userId}-${Date.now()}.${ext}`;
  const bytes = await readBytes(image.uri);
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: image.mimeType });
  if (error) throw error;
  try {
    await save(groupId, { path });
  } catch (e) {
    await removeFile(path);
    throw e;
  }
  await removeFile(old);
}

/** Fotoğraf yerine bir eserin kapağı; `mediaId` verilmezse yalnızca kaldırır. */
export async function setGroupCover(groupId: string, mediaId: string | undefined, old?: string | null) {
  await save(groupId, { mediaId });
  await removeFile(old);
}

export async function reportGroupPhoto(groupId: string, reason: string) {
  const { error } = await supabase.rpc("report_group_photo", { p_group: groupId, p_reason: reason.slice(0, 500) });
  if (error) throw error;
}
