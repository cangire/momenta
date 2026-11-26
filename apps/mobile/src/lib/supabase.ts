import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

/** .env doldurulmadıysa uygulama çökmek yerine bir uyarı ekranı gösterir. */
export const isSupabaseConfigured = url.length > 0 && publishableKey.length > 0;

export const supabase = createClient(
  isSupabaseConfigured ? url : "http://localhost:54321",
  isSupabaseConfigured ? publishableKey : "sb_publishable_placeholder",
  {
    auth: {
      storage: Platform.OS === "web" ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      // Onay e-postasındaki link uygulamaya ?code=… ile döner; oturum bu kodla açılır.
      flowType: "pkce",
    },
  },
);

// Uygulama ön plandayken oturum token'ını otomatik yenile.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
