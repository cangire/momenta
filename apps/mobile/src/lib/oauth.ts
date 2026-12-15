// Google / Apple ile giriş: Supabase OAuth, tarayıcı akışı (yeni yerel paket gerekmez; Steam / Xbox bağlantısı gibi).
// Telefonda: uygulama içi tarayıcı (openAuthSessionAsync) açılır, dönüş adresindeki ?code= ile oturum açılır.
// Web'de: sayfa sağlayıcıya gider, /auth-callback?code=… ile döner (auth-callback ekranı oturumu açar).
// Apple: hesap silinirken Apple bağlantısının kaldırılması gerekiyor (App Store kuralı); bunun için ilk girişte Apple'ın
// yenileme anahtarı istemcinin okuyamadığı bir tabloya yazılır (save_apple_token), delete-account onu kullanır.

import type { Session } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { logError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";

export type OAuthProvider = "google" | "apple";
export type OAuthResult = "ok" | "cancelled" | "error";

/** Dönüş adresinden kod ya da sağlayıcı hatası (sorgu ya da # kısmında gelebilir). */
export function parseAuthReturn(url: string): { code: string | null; error: string | null } {
  const params = new URLSearchParams();
  const [, rest = ""] = url.split("?");
  const [query = "", hash = ""] = rest.split("#");
  for (const part of [query, hash, url.includes("?") ? "" : (url.split("#")[1] ?? "")]) {
    new URLSearchParams(part).forEach((v, k) => params.set(k, v));
  }
  return {
    code: params.get("code"),
    error: params.get("error_description") ?? params.get("error"),
  };
}

const exchanges = new Map<string, Promise<boolean>>();

/**
 * Kodu bir kez oturuma çevirir. PKCE kodu tek kullanımlık; Android'de dönüş hem tarayıcı akışına hem auth-callback
 * ekranına düşebildiği için aynı kod ikinci kez gönderilmez, ilk sonucun beklenmesi yeter.
 */
export function exchangeCodeOnce(code: string): Promise<boolean> {
  let pending = exchanges.get(code);
  if (!pending) {
    pending = supabase.auth.exchangeCodeForSession(code).then(async ({ data, error }) => {
      if (error) return false;
      await saveAppleToken(data.session).catch((e) => logError(e, "oauth.saveAppleToken"));
      return true;
    });
    exchanges.set(code, pending);
  }
  return pending;
}

/** Apple ile girişte Apple'ın yenileme anahtarını sakla (hesap silinirken Apple bağlantısını kaldırmak için). */
export async function saveAppleToken(session: Session | null): Promise<void> {
  if (!session || session.user.app_metadata?.provider !== "apple") return;
  const token = session.provider_refresh_token;
  if (!token) return;
  const { error } = await supabase.rpc("save_apple_token", { p_token: token });
  if (error) throw error;
}

export async function signInWithProvider(provider: OAuthProvider): Promise<OAuthResult> {
  const redirectTo = Linking.createURL("auth-callback");
  if (Platform.OS === "web") {
    // Sayfa sağlayıcıya yönlenir; dönüşü auth-callback ekranı işler.
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) logError(error, `oauth.${provider}`);
    return error ? "error" : "ok";
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data?.url) {
    if (error) logError(error, `oauth.${provider}`);
    return "error";
  }
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success") return "cancelled";
  const { code } = parseAuthReturn(result.url);
  if (!code) return "error";
  return (await exchangeCodeOnce(code)) ? "ok" : "error";
}
