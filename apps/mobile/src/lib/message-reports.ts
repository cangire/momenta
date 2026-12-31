import { supabase } from "@/lib/supabase";

/** Şikâyet ettiğin mesajlar: içeriği sana bir daha gösterilmez. Alınamazsa sohbet yine de açılır. */
export async function getReportedMessageIds(): Promise<Set<string>> {
  const { data, error } = await supabase.rpc("my_reported_messages");
  return new Set(error ? [] : ((data as string[] | null) ?? []));
}

/** Karşı tarafın mesajını şikâyet et; sunucu yalnızca o mesajın kopyasını incelemeye alır. */
export async function reportMessage(id: string, group: boolean, reason: string) {
  const { error } = await supabase.rpc("report_message", { p_id: id, p_group: group, p_reason: reason.slice(0, 500) });
  if (error) throw error;
}

/** Yönetici mesaj göndermeni geçici olarak kısıtladıysa gönderme bu hatayla reddedilir. */
export const isMessagingRestricted = (e: unknown) =>
  !!e && typeof e === "object" && "message" in e && String(e.message).includes("messaging_restricted");
