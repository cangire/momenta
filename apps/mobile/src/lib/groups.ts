import type { ChatGif, MediaType, MemeImage, UserSummary } from "@momenta/shared";

import type { ChatPostRef } from "@/lib/chat-posts";
import { getReportedMessageIds } from "@/lib/message-reports";
import type { PostType } from "@/lib/social";
import { supabase } from "@/lib/supabase";

export type GroupRole = "owner" | "admin" | "member";

/** Bu roldeki kişi, o roldekini (gruptan ayrıldıysa rolü yok) çıkarabilir ve mesajını silebilir mi. Sunucu da denetler. */
export const canModerate = (mine: GroupRole | undefined, target: GroupRole | undefined) =>
  mine === "owner" || (mine === "admin" && (target ?? "member") === "member");

export interface GroupSummary {
  id: string;
  name: string;
  role: GroupRole;
  media: { id: string; type: MediaType; title: string; posterUrl: string | null } | null;
  list: { id: string; title: string } | null;
  memberCount: number;
  memberAvatars: (string | null)[];
  lastMessage: {
    body: string;
    at: string;
    sender: string;
    spoiler: boolean;
    deleted?: boolean;
    reported?: boolean;
  } | null;
  unread: number;
  updatedAt: string;
  /** Yöneticinin koyduğu fotoğraf (özel depodaki yolu; lib/group-photo) ya da seçtiği eser kapağı. */
  photo?: { path: string; mine: boolean } | null;
  cover?: { type: MediaType; title: string; posterUrl: string | null } | null;
}

export interface GroupMessage {
  id: string;
  senderId: string;
  body: string;
  hasSpoiler: boolean;
  createdAt: string;
  meme: MemeImage | null;
  /** KLIPY GIF'i ya da çıkartması. */
  gif?: ChatGif | null;
  /** Paylaşılan içerik (Reels'ten "bunu izleyelim mi?"). */
  media: { id: string; type: MediaType; title: string; posterUrl: string | null; year: number | null } | null;
  /** Akıştan gönderilen paylaşımın bağı; içeriği kart açılırken bakanın yetkisiyle okunur (lib/chat-posts). */
  post?: ChatPostRef | null;
  /** Yanıtladığı mesaj. */
  replyTo?: string | null;
  /** Grup yöneticisi sildi (`deleted` ile birlikte). */
  removedByAdmin?: boolean;
  /** Gönderen sildi: içerik yok, yerinde "silindi" yazar. */
  deleted?: boolean;
  /** Sen şikâyet ettin: içeriği sana gösterilmez. */
  reported?: boolean;
}

/** Silinen mesajın ekranda kalan hali: içerik yok, yalnızca iz. */
export const asDeletedGroupMessage = (m: GroupMessage, removedByAdmin = false): GroupMessage => ({
  ...m,
  body: "",
  hasSpoiler: false,
  meme: null,
  gif: null,
  media: null,
  post: null,
  deleted: true,
  removedByAdmin,
});

/** Şikâyet ettiğin mesaj: içeriği yalnızca sana görünmez. */
export const asReportedGroupMessage = (m: GroupMessage): GroupMessage => ({
  ...asDeletedGroupMessage(m),
  deleted: false,
  reported: true,
});

export interface GroupMember extends UserSummary {
  role: GroupRole;
}

interface GroupRow {
  id: string;
  name: string;
  role: GroupRole;
  media_id: string | null;
  media_type: MediaType | null;
  media_title: string | null;
  poster_url: string | null;
  list_id: string | null;
  list_title: string | null;
  member_count: number;
  member_avatars: (string | null)[] | null;
  last_message: string | null;
  last_message_at: string | null;
  last_sender: string | null;
  last_spoiler: boolean | null;
  last_deleted?: boolean;
  last_reported?: boolean;
  unread: number;
  updated_at: string;
  photo_path?: string | null;
  photo_mine?: boolean;
  cover_type?: MediaType | null;
  cover_title?: string | null;
  cover_poster?: string | null;
}

export async function getMyGroups(): Promise<GroupSummary[]> {
  const { data, error } = await supabase.rpc("my_groups");
  if (error) throw error;
  return ((data as GroupRow[]) ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    media:
      r.media_id && r.media_type
        ? { id: r.media_id, type: r.media_type, title: r.media_title ?? "", posterUrl: r.poster_url }
        : null,
    list: r.list_id ? { id: r.list_id, title: r.list_title ?? "" } : null,
    memberCount: r.member_count,
    memberAvatars: r.member_avatars ?? [],
    // Yazısız mesajda (GIF, içerik, paylaşım) gövde boş: yine de son mesaj sayılır.
    lastMessage: r.last_message_at
      ? {
          body: r.last_message ?? "",
          at: r.last_message_at,
          sender: r.last_sender ?? "",
          spoiler: !!r.last_spoiler,
          deleted: !!r.last_deleted,
          reported: !!r.last_reported,
        }
      : null,
    unread: Number(r.unread),
    updatedAt: r.updated_at,
    photo: r.photo_path ? { path: r.photo_path, mine: !!r.photo_mine } : null,
    cover: r.cover_type ? { type: r.cover_type, title: r.cover_title ?? "", posterUrl: r.cover_poster ?? null } : null,
  }));
}

export async function createGroup(input: {
  name: string;
  mediaId?: string | null;
  listId?: string | null;
  memberIds: string[];
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_chat_group", {
    p_name: input.name,
    p_media: input.mediaId ?? null,
    p_list: input.listId ?? null,
    p_members: input.memberIds,
  });
  if (error) throw error;
  return data as string;
}

export async function addMembers(groupId: string, userIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("add_group_members", { p_group: groupId, p_users: userIds });
  if (error) throw error;
  return data as number;
}

export async function getMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase
    .from("chat_group_members")
    .select("role, profile:profiles(id, username, display_name, avatar_url)")
    .eq("group_id", groupId)
    .order("joined_at");
  if (error) throw error;
  type P = { id: string; username: string; display_name: string | null; avatar_url: string | null };
  return (data ?? []).flatMap((r) => {
    const p = (Array.isArray(r.profile) ? r.profile[0] : r.profile) as P | null;
    return p
      ? [{ id: p.id, username: p.username, displayName: p.display_name, avatarUrl: p.avatar_url, role: r.role }]
      : [];
  });
}

export async function removeMember(groupId: string, userId: string) {
  const { error } = await supabase.from("chat_group_members").delete().eq("group_id", groupId).eq("user_id", userId);
  if (error) throw error;
}

/** Yönetici yap ya da yöneticiliğini al (yalnızca kurucu). */
export async function setGroupAdmin(groupId: string, userId: string, admin: boolean) {
  const { error } = await supabase.rpc("set_group_admin", { p_group: groupId, p_user: userId, p_admin: admin });
  if (error) throw error;
}

/** Başkasının mesajını herkesten sil (kurucu, yönetici). */
export async function removeGroupMessage(id: string) {
  const { error } = await supabase.rpc("remove_group_message", { p_id: id });
  if (error) throw error;
}

/** Grubu ve bütün mesajlarını herkesten sil (yalnızca kurucu). */
export async function disbandGroup(groupId: string) {
  const { error } = await supabase.rpc("disband_group", { p_group: groupId });
  if (error) throw error;
}

export async function renameGroup(groupId: string, name: string) {
  const { error } = await supabase
    .from("chat_groups")
    .update({ name: name.trim(), updated_at: new Date().toISOString() })
    .eq("id", groupId);
  if (error) throw error;
}

const toMessage = (m: {
  id: string;
  sender_id: string;
  body: string;
  has_spoiler: boolean;
  created_at: string;
  meme?: MemeImage | null;
  gif?: ChatGif | null;
  media?: GroupMessage["media"];
  post_type?: PostType | "poll" | null;
  post_id?: string | null;
  deleted_at?: string | null;
  reply_to?: string | null;
  removed_by_admin?: boolean;
}): GroupMessage => ({
  id: m.id,
  senderId: m.sender_id,
  body: m.body,
  hasSpoiler: m.has_spoiler,
  createdAt: m.created_at,
  meme: m.meme ?? null,
  gif: m.gif ?? null,
  media: m.media ?? null,
  post: m.post_type && m.post_id ? { type: m.post_type, id: m.post_id } : null,
  deleted: !!m.deleted_at,
  replyTo: m.reply_to ?? null,
  removedByAdmin: !!m.removed_by_admin,
});

// Sunucuda henüz olmayan sütunsuz sorgula (yalnızca yedek; migration güncellemeden önce yayınlanır).
let hasGifColumn = true;
let hasPostColumns = true;
let hasDeletedColumn = true;
let hasReplyColumn = true;
let hasRemovedColumn = true;
const groupColumns = () =>
  `id, sender_id, body, has_spoiler, created_at, meme, media${hasGifColumn ? ", gif" : ""}${hasPostColumns ? ", post_type, post_id" : ""}${hasDeletedColumn ? ", deleted_at" : ""}${hasReplyColumn ? ", reply_to" : ""}${hasRemovedColumn ? ", removed_by_admin" : ""}`;

/** Hata eksik bir sütundansa onu sorgudan çıkarır; yeniden denemeye değerse true. */
function dropMissingColumn(message: string): boolean {
  if (hasPostColumns && /post_(type|id)/.test(message)) {
    hasPostColumns = false;
    return true;
  }
  if (hasDeletedColumn && /deleted_at/.test(message)) {
    hasDeletedColumn = false;
    return true;
  }
  if (hasRemovedColumn && /removed_by_admin/.test(message)) {
    hasRemovedColumn = false;
    return true;
  }
  if (hasReplyColumn && /reply_to/.test(message)) {
    hasReplyColumn = false;
    return true;
  }
  if (hasGifColumn && /gif/.test(message)) {
    hasGifColumn = false;
    return true;
  }
  return false;
}

export async function getGroupMessages(groupId: string): Promise<GroupMessage[]> {
  const reportedIds = getReportedMessageIds();
  let res = await groupMessagesQuery(groupId);
  while (res.error && dropMissingColumn(res.error.message)) res = await groupMessagesQuery(groupId);
  if (res.error) throw res.error;
  const reported = await reportedIds;
  return ((res.data ?? []) as unknown as Parameters<typeof toMessage>[0][])
    .reverse()
    .map(toMessage)
    .map((m) => (reported.has(m.id) && !m.deleted ? asReportedGroupMessage(m) : m));
}

function groupMessagesQuery(groupId: string) {
  return supabase
    .from("chat_group_messages")
    .select(groupColumns())
    .eq("group_id", groupId)
    .order("created_at", { ascending: false })
    .limit(300);
}

export async function sendGroupMessage(
  groupId: string,
  body: string,
  hasSpoiler: boolean,
  memeId?: string,
  mediaId?: string,
  gif?: ChatGif,
  replyTo?: string,
): Promise<GroupMessage> {
  const { data, error } = await supabase
    .from("chat_group_messages")
    .insert({
      group_id: groupId,
      body: body.trim(),
      has_spoiler: hasSpoiler,
      meme_id: memeId ?? null,
      media_id: mediaId ?? null,
      ...(gif ? { gif } : {}),
      ...(replyTo && hasReplyColumn ? { reply_to: replyTo } : {}),
    })
    .select(groupColumns())
    .single();
  if (error) throw error;
  return toMessage(data as unknown as Parameters<typeof toMessage>[0]);
}

/** Grubu okundu say: son okuma zamanı + bu grubun zil bildirimleri. */
export async function markGroupRead(groupId: string, myId: string) {
  const now = new Date().toISOString();
  await Promise.all([
    supabase.from("chat_group_members").update({ last_read_at: now }).eq("group_id", groupId).eq("user_id", myId),
    supabase
      .from("notifications")
      .update({ read_at: now })
      .eq("user_id", myId)
      .eq("url", `/group/${groupId}`)
      .is("read_at", null),
  ]);
}

/** Üyelerin son okuma zamanları ("görüldü"); okundu bilgisini kapatanlar dahil değil. */
export async function getGroupSeen(groupId: string): Promise<Map<string, string>> {
  const { data } = await supabase.rpc("group_seen", { p_group: groupId });
  return new Map(((data ?? []) as { user_id: string; last_read_at: string }[]).map((r) => [r.user_id, r.last_read_at]));
}

/** Grubu canlı dinle; `onUpdate`: mesaj değişti (gönderen sildi). */
export function subscribeGroup(
  groupId: string,
  onMessage: (m: GroupMessage) => void,
  onUpdate: (m: GroupMessage) => void,
): () => void {
  const channel = supabase
    .channel(`group:${groupId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_group_messages", filter: `group_id=eq.${groupId}` },
      (payload) => onMessage(toMessage(payload.new as Parameters<typeof toMessage>[0])),
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "chat_group_messages", filter: `group_id=eq.${groupId}` },
      (payload) => onUpdate(toMessage(payload.new as Parameters<typeof toMessage>[0])),
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}
