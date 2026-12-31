import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

import { requestFailed, requestSucceeded, setProbe } from "@/lib/network-status";
import { getLocale, getRegion } from "@/lib/i18n";
import { getTitleMode } from "@/lib/title-mode";
import { secureStorage } from "@/lib/secure-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

/** .env doldurulmadıysa uygulama çökmek yerine bir uyarı ekranı gösterir. */
export const isSupabaseConfigured = url.length > 0 && publishableKey.length > 0;

export const supabase = createClient(
  isSupabaseConfigured ? url : "http://localhost:54321",
  isSupabaseConfigured ? publishableKey : "sb_publishable_placeholder",
  {
    auth: {
      // Telefonda oturum anahtarları Keychain / Keystore'da (şifreli).
      storage: Platform.OS === "web" ? undefined : secureStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      // Onay e-postasındaki link uygulamaya ?code=… ile döner; oturum bu kodla açılır.
      flowType: "pkce",
    },
    global: {
      // Sunucu (edge function) hata mesajlarını seçili dilde döndürsün.
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("Accept-Language", getLocale());
        // İçerik adı tercihi (lib/title-mode.ts): varsayılanda başlık gönderilmez.
        const mode = getTitleMode();
        if (mode !== "auto") headers.set("X-Title-Mode", mode);
        // Sunucu fonksiyonlarına bölge (podcast / müzik listeleri); REST isteklerine gerekmez.
        if (String(input instanceof Request ? input.url : input).includes("/functions/v1/")) {
          headers.set("X-Region", getRegion());
        }
        return fetch(input, { ...init, headers }).then(
          (res) => {
            requestSucceeded();
            return res;
          },
          (e) => {
            requestFailed(e);
            throw e;
          },
        );
      },
    },
  },
);

// Bağlantı yoklaması (lib/network-status.ts): oturum istemeyen en küçük uç.
if (isSupabaseConfigured)
  setProbe((signal) => fetch(`${url}/auth/v1/health`, { headers: { apikey: publishableKey }, signal }));

// Uygulama ön plandayken oturum token'ını otomatik yenile.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
