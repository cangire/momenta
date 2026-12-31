import type { FeedItem, LibraryStatus, MediaType, MemeImage } from "@momenta/shared";
import type { Href } from "expo-router";

import { postTarget, type PostType } from "@/lib/social";
import { supabase } from "@/lib/supabase";

/** Sohbet mesajındaki paylaşım bağı; "poll" kendi kartıyla çizilir (poll-card.tsx). */
export interface ChatPostRef {
  type: PostType | "poll";
  id: string;
}

/** Sohbette gösterilen paylaşım: yalnızca bakanın görebildiği hâliyle gelir. */
export interface ChatPost extends ChatPostRef {
  user: { id: string; username: string; displayName: string | null; avatarUrl: string | null };
  media: { id: string; type: MediaType; title: string; posterUrl: string | null } | null;
  status: LibraryStatus | null;
  rating: number | null;
  /** Liste / eser adı. */
  title: string | null;
  body: string | null;
  hasSpoiler: boolean;
  imageUrl: string | null;
  meme: MemeImage | null;
}

/** Gönderilecek yer: grup ya da kişi. */
export interface ChatTarget {
  kind: "group" | "person";
  id: string;
}

/** Akıştaki paylaşımı gruba ya da kişiye gönder; açılacak sohbetin kimliği döner. Yetkiler sunucuda denetlenir. */
export async function sendPostToChat(to: ChatTarget, item: FeedItem): Promise<string> {
  const target = postTarget(item);
  const what = { p_type: target.t, p_id: target.id ?? null, p_user: target.u ?? null, p_media: target.m ?? null };
  const { data, error } =
    to.kind === "group"
      ? await supabase.rpc("send_post_to_chat", { p_group: to.id, ...what })
      : await supabase.rpc("send_post_to_person", { p_to: to.id, ...what });
  if (error) throw error;
  return to.kind === "group" ? to.id : (data as string);
}

interface Row {
  post_type: PostType;
  post_id: string;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  media_id: string | null;
  media_type: MediaType | null;
  media_title: string | null;
  poster_url: string | null;
  status: LibraryStatus | null;
  rating: number | null;
  title: string | null;
  body: string | null;
  has_spoiler: boolean;
  image_url: string | null;
  meme: MemeImage | null;
}

const toPost = (r: Row): ChatPost => ({
  type: r.post_type,
  id: r.post_id,
  user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
  media:
    r.media_id && r.media_type
      ? { id: r.media_id, type: r.media_type, title: r.media_title ?? "", posterUrl: r.poster_url }
      : null,
  status: r.status,
  rating: r.rating,
  title: r.title,
  body: r.body,
  hasSpoiler: r.has_spoiler,
  imageUrl: r.image_url,
  meme: r.meme,
});

const refKey = (r: ChatPostRef) => `${r.type}:${r.id}`;

// Mesajlar kartlarını tek tek ister; aynı anda gelenler tek istekte toplanır.
let queue: { ref: ChatPostRef; resolve: (p: ChatPost | null) => void; reject: (e: unknown) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** Paylaşım kartı; null: silinmiş ya da bakana kapalı. Bağlantı hatasında reddeder. */
export function getChatPost(ref: ChatPostRef): Promise<ChatPost | null> {
  return new Promise((resolve, reject) => {
    queue.push({ ref, resolve, reject });
    timer ??= setTimeout(flush, 40);
  });
}

async function flush() {
  const batch = queue;
  queue = [];
  timer = null;
  // Sunucu bir istekte en çok 200 kayıt döndürür; fazlası ikinci isteğe kalır.
  for (let i = 0; i < batch.length; i += 200) {
    const part = batch.slice(i, i + 200);
    try {
      const { data, error } = await supabase.rpc("chat_posts", {
        p_items: part.map((b) => ({ t: b.ref.type, id: b.ref.id })),
      });
      if (error) throw error;
      const found = new Map(((data as Row[]) ?? []).map((r) => [`${r.post_type}:${r.post_id}`, toPost(r)]));
      part.forEach((b) => b.resolve(found.get(refKey(b.ref)) ?? null));
    } catch (e) {
      part.forEach((b) => b.reject(e));
    }
  }
}

/** Karta dokununca açılan sayfa: paylaşımın kendisi (yorumlarıyla). */
export function chatPostHref(p: ChatPost): Href | null {
  if (p.type === "meme") return { pathname: "/meme/[id]", params: { id: p.id } };
  if (p.type === "creation") return { pathname: "/creation/[id]", params: { id: p.id } };
  if (p.type === "list") return { pathname: "/list/[id]", params: { id: p.id } };
  if (p.type === "post") return { pathname: "/post/[id]", params: { id: p.id } };
  if (!p.media) return null;
  // Hareket sayfası kütüphane kaydına bağlı; kaydı olmayanın yorumu içerik sayfasında okunur.
  if (p.status) return { pathname: "/activity", params: { user: p.user.id, media: p.media.id } };
  return { pathname: "/media/[id]", params: { id: p.media.id } };
}
