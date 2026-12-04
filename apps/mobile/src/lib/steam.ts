import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { FunctionsHttpError } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";

export interface SteamLink {
  steamId: string;
  displayName: string | null;
  avatarUrl: string | null;
  lastSyncedAt: string | null;
  itemCount: number | null;
}

export async function getSteamLink(userId: string): Promise<SteamLink | null> {
  const { data, error } = await supabase
    .from("linked_accounts")
    .select("external_user_id, display_name, avatar_url, last_synced_at, item_count")
    .eq("user_id", userId)
    .eq("platform", "steam")
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        steamId: data.external_user_id,
        displayName: data.display_name,
        avatarUrl: data.avatar_url,
        lastSyncedAt: data.last_synced_at,
        itemCount: data.item_count,
      }
    : null;
}

export type LinkResult = "ok" | "cancelled" | "taken" | "expired" | "error";

/** Steam girişini uygulama içi tarayıcıda açar; dönüşte sonucu bildirir. */
export async function linkSteam(): Promise<LinkResult> {
  // Expo Go'da exp://…, kurulu uygulamada momenta://… adresi üretir.
  const returnUrl = Linking.createURL("steam-linked");
  const { data, error } = await supabase.functions.invoke<{ url: string }>("steam-link-start", {
    body: { returnUrl },
  });
  if (error || !data) return "error";

  const result = await WebBrowser.openAuthSessionAsync(data.url, returnUrl);
  if (result.type !== "success") return "cancelled";
  return (await finishLink(result.url)) as LinkResult;
}

/**
 * Tarayıcı akışının dönüşü: "confirm" ise tek kullanımlık kodu oturumla onaylatır (hesap ancak isteği başlatan
 * kullanıcıya bağlanır). Dönen değer: ok | cancelled | taken | expired | error.
 */
export async function finishLink(url: string): Promise<string> {
  const params = Linking.parse(url).queryParams ?? {};
  const status = typeof params.status === "string" ? params.status : "error";
  if (status !== "confirm") return status;
  const code = typeof params.code === "string" ? params.code : "";
  const { data, error } = await supabase.functions.invoke<{ status: string }>("link-confirm", { body: { code } });
  if (error || !data) return "error";
  return data.status === "mismatch" ? "error" : data.status;
}

export type SyncResult =
  | { ok: true; total: number; imported: number; updated: number; wishlisted: number }
  | { ok: false; reason: "private" | "error" };

export async function syncSteam(): Promise<SyncResult> {
  const { data, error } = await supabase.functions.invoke<{
    total: number;
    imported: number;
    updated: number;
    wishlisted: number;
  }>("steam-sync");
  if (error) {
    if (error instanceof FunctionsHttpError && error.context.status === 409) return { ok: false, reason: "private" };
    return { ok: false, reason: "error" };
  }
  return data ? { ok: true, ...data } : { ok: false, reason: "error" };
}

export async function unlinkSteam(userId: string): Promise<void> {
  const { error } = await supabase.from("linked_accounts").delete().eq("user_id", userId).eq("platform", "steam");
  if (error) throw error;
}

export const STEAM_PRIVACY_URL = "https://steamcommunity.com/my/edit/settings";
