import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { supabase } from "@/lib/supabase";

export interface XboxLink {
  gamertag: string;
  avatarUrl: string | null;
  lastSyncedAt: string | null;
  itemCount: number | null;
}

export async function getXboxLink(userId: string): Promise<XboxLink | null> {
  const { data, error } = await supabase
    .from("linked_accounts")
    .select("external_user_id, display_name, avatar_url, last_synced_at, item_count")
    .eq("user_id", userId)
    .eq("platform", "xbox")
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        gamertag: data.display_name ?? data.external_user_id,
        avatarUrl: data.avatar_url,
        lastSyncedAt: data.last_synced_at,
        itemCount: data.item_count,
      }
    : null;
}

export type XboxLinkResult = "ok" | "cancelled" | "taken" | "error" | "not_configured";

/** Microsoft hesabıyla girişi (OpenXBL üzerinden) uygulama içi tarayıcıda açar. */
export async function linkXbox(): Promise<XboxLinkResult> {
  const returnUrl = Linking.createURL("xbox-linked");
  const { data, error } = await supabase.functions.invoke<{ url: string }>("xbox-link-start", {
    body: { returnUrl },
  });
  if (error) {
    // 503 → sunucuda OpenXBL anahtarı henüz tanımlı değil.
    const status = (error as { context?: { status?: number } }).context?.status;
    return status === 503 ? "not_configured" : "error";
  }
  if (!data) return "error";
  const result = await WebBrowser.openAuthSessionAsync(data.url, returnUrl);
  if (result.type !== "success") return "cancelled";
  const status = Linking.parse(result.url).queryParams?.status;
  return (typeof status === "string" ? status : "error") as XboxLinkResult;
}

export async function syncXbox(): Promise<{ total: number; imported: number } | null> {
  const { data, error } = await supabase.functions.invoke<{ total: number; imported: number }>("xbox-sync");
  return error || !data ? null : data;
}

export async function unlinkXbox(): Promise<void> {
  await supabase.functions.invoke("xbox-sync", { body: { unlink: true } });
}

export type KeyResult =
  { ok: true; gamertag: string } | { ok: false; reason: "invalid_format" | "invalid_key" | "taken" | "error" };

/** Kullanıcının kendi OpenXBL API anahtarıyla bağlar (xbl.io → Profil → API Key). */
export async function connectXboxWithKey(key: string): Promise<KeyResult> {
  const { data, error } = await supabase.functions.invoke<{ ok: true; gamertag: string }>("xbox-connect-key", {
    body: { key },
  });
  if (data?.ok) return data;
  let reason: string = "error";
  try {
    // deno-style hata gövdesi: { error: "invalid_key" }
    const body = await (error as { context?: Response }).context?.json();
    reason = body?.error ?? "error";
  } catch {
    // yoksay
  }
  return {
    ok: false,
    reason: (["invalid_format", "invalid_key", "taken"].includes(reason) ? reason : "error") as never,
  };
}

export const OPENXBL_SITE = "https://xbl.io";
