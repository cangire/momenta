import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

export type FeedbackKind = "bug" | "idea" | "other";
export type FeedbackStatus = "new" | "seen" | "done";

export const feedbackKindLabels = (): Record<FeedbackKind, string> => ({
  bug: t("feedback.kindBug"),
  idea: t("feedback.kindIdea"),
  other: t("feedback.kindOther"),
});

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
  /** Geri bildirim ajanının değerlendirmesi (yalnızca yönetici listesinde). */
  ai?: FeedbackAi | null;
  aiStatus?: "pending" | "done" | "error";
}

export interface FeedbackAi {
  category: "bug" | "suggestion" | "complaint" | "praise" | "question" | "other";
  priority: "low" | "normal" | "high" | "urgent";
  summary: string;
  action: string;
  duplicate_of: string;
  spam: boolean;
  reply: string;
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
  ai?: FeedbackAi | null;
  ai_status?: "pending" | "done" | "error";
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
  ai: r.ai ?? null,
  aiStatus: r.ai_status,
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

/** `extra`: ek bağlam (ör. ana sayfa kartından gelindiyse seçilen ruh hali: `{ mood: "love" }`). */
export async function sendFeedback(kind: FeedbackKind, body: string, extra: Record<string, string> = {}) {
  const { error } = await supabase
    .from("feedback")
    .insert({ kind, body: body.trim(), context: { ...deviceContext(), ...extra } });
  if (error) throw new Error(error.message);
}

/** Yapay zekâ çıktısını üreten özellik (bildirimde hangi ekrandan geldiği). */
export type AiFeature = "assistant" | "deniz" | "creatorInsights" | "creatorPolish";

/**
 * Uygunsuz / yanlış yapay zekâ çıktısını bildir (Google Play yapay zekâ içerik politikası). Geri bildirim olarak
 * kaydedilir; yönetici listesinde "[AI · özellik]" önekiyle ve çıktının kendisiyle görünür.
 */
export async function reportAiOutput(feature: AiFeature, reason: string, output: string) {
  const body = `[AI · ${feature}] ${reason}\n\n${output.trim()}`.slice(0, 2000);
  const { error } = await supabase
    .from("feedback")
    .insert({ kind: "other", body, context: { ...deviceContext(), ai: feature } });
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
