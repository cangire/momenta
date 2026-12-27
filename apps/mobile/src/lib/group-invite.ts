import AsyncStorage from "@react-native-async-storage/async-storage";
import { Share } from "react-native";

import { t } from "@/lib/i18n";
import { shareUrl } from "@/lib/share";
import { supabase } from "@/lib/supabase";
import { trackEvent } from "@/lib/usage";

const KEY = "momenta.pendingGroupInvite";
/** Bağlantıya dokunup kaydolmayan kişiye haftalar sonra davet ekranı açılmasın. */
const KEEP_MS = 7 * 86400_000;

/** Grubun davet kodu (yoksa üretilir, süresi 30 güne uzar). `reset`: eski bağlantıyı kapatıp yenisini verir (kurucu). */
export async function groupInviteCode(groupId: string, reset = false): Promise<string> {
  const { data, error } = await supabase.rpc("group_invite_code", { p_group: groupId, p_reset: reset });
  if (error) throw error;
  return data as string;
}

/** Sistem paylaşım menüsü: davet metni + bağlantı. */
export async function shareGroupInvite(groupId: string, name: string) {
  const url = shareUrl("group", await groupInviteCode(groupId));
  trackEvent("action:share.group");
  await Share.share({ message: `${t("groupInvite.shareText", { name })}\n${url}`, url }).catch(() => {});
}

export interface GroupInvitePreview {
  name: string;
  count: number;
}

/** Bağlantının önizlemesi (oturum gerekmez); süresi dolmuş ya da yenilenmiş bağlantıda null. */
export async function getGroupInvite(code: string): Promise<GroupInvitePreview | null> {
  const { data, error } = await supabase.rpc("share_preview", { p_kind: "group", p_id: code });
  if (error) throw error;
  const d = data as { kind?: string; name?: string; count?: number } | null;
  return d?.kind === "group" ? { name: d.name ?? "", count: d.count ?? 0 } : null;
}

export type JoinError = "invalid" | "full" | "tooMany" | "failed";

/** Gruba katıl; zaten üyeyse de grubun kimliği döner. */
export async function joinGroup(code: string): Promise<{ id: string } | { error: JoinError }> {
  const { data, error } = await supabase.rpc("join_chat_group", { p_code: code });
  if (!error) {
    trackEvent("action:group.joined");
    return { id: data as string };
  }
  if (error.message.includes("invite_invalid")) return { error: "invalid" };
  if (error.message.includes("group_full")) return { error: "full" };
  if (error.message.includes("too_many")) return { error: "tooMany" };
  return { error: "failed" };
}

/** Oturumsuz açılan davet: giriş ya da kayıttan sonra ana sayfa bunu alıp katılma ekranını açar. */
export async function rememberGroupInvite(code: string) {
  await AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => {});
}

/** Bekleyen daveti alır ve siler (bir kez kullanılır). */
export async function takePendingGroupInvite(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY);
    const { code, at } = JSON.parse(raw) as { code?: string; at?: number };
    return code && at && Date.now() - at < KEEP_MS ? code : null;
  } catch {
    return null;
  }
}
