import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";

export type FeedbackKind = "bug" | "idea" | "other";
export type FeedbackStatus = "new" | "seen" | "done";

export const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
  bug: "Hata",
  idea: "Öneri",
  other: "Diğer",
};

export interface Feedback {
  id: string;
  createdAt: string;
  kind: FeedbackKind;
  body: string;
  context: Record<string, string>;
  status: FeedbackStatus;
  reply: string | null;
  repliedAt: string | null;
  /** Yalnızca yönetici listesinde. */
  username?: string;
  displayName?: string | null;
}

type Row = {
  id: string;
  created_at: string;
  kind: FeedbackKind;
  body: string;
  context: Record<string, string> | null;
  status: FeedbackStatus;
  reply: string | null;
  replied_at: string | null;
  username?: string;
  display_name?: string | null;
};

const toFeedback = (r: Row): Feedback => ({
  id: r.id,
  createdAt: r.created_at,
  kind: r.kind,
  body: r.body,
  context: r.context ?? {},
  status: r.status,
  reply: r.reply,
  repliedAt: r.replied_at,
  username: r.username,
  displayName: r.display_name,
});

/** Cihaz ve sürüm bilgisi (hataları ayıklamak için; kişisel veri yok). */
function deviceContext(): Record<string, string> {
  return {
    platform: Platform.OS,
    os: String(Platform.Version),
    app: Constants.expoConfig?.version ?? "?",
    device: Device.modelName ?? "?",
  };
}

export async function sendFeedback(kind: FeedbackKind, body: string) {
  const { error } = await supabase.from("feedback").insert({ kind, body: body.trim(), context: deviceContext() });
  if (error) throw new Error(error.message);
}

export async function getMyFeedback(userId: string): Promise<Feedback[]> {
  const { data, error } = await supabase
    .from("feedback")
    .select("id, created_at, kind, body, context, status, reply, replied_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  return ((data as Row[]) ?? []).map(toFeedback);
}

export async function getAdminFeedback(status: FeedbackStatus | null): Promise<Feedback[]> {
  const { data, error } = await supabase.rpc("admin_feedback", { p_status: status });
  if (error) throw error;
  return ((data as Row[]) ?? []).map(toFeedback);
}

export async function updateFeedback(id: string, status: FeedbackStatus, reply?: string) {
  const { error } = await supabase.rpc("admin_update_feedback", { p_id: id, p_status: status, p_reply: reply ?? null });
  if (error) throw new Error(error.message);
}
