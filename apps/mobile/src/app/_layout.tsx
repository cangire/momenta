import { Stack } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { lockPortrait } from "@/lib/orientation";
import { initSentry, Sentry, setSentryUser } from "@/lib/sentry";
import { isSupabaseConfigured } from "@/lib/supabase";
import { AuthProvider, useAuth } from "@/providers/auth-provider";

initSentry();

function RootNavigator() {
  const { loading, session, profile, addingAccount } = useAuth();

  useEffect(() => {
    setSentryUser(session?.user.id ?? null);
  }, [session?.user.id]);

  // Uygulama dik çalışır; yalnızca Reels ekranı yan çevrilebilir (orada kilit açılır).
  useEffect(() => {
    if (Platform.OS !== "web") {
      lockPortrait();
    }
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  // Hesap eklerken mevcut oturum açık kalır ama giriş ekranı gösterilir.
  const signedIn = session !== null && !addingAccount;
  const hasProfile = profile !== null;

  // Stack.Protected: guard false olduğunda o ekranlara gidilemez,
  // Expo Router kullanıcıyı erişebildiği ilk ekrana yönlendirir.
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        {/* Onay linki yalnızca oturum yokken anlamlı; oturum açılınca guard kullanıcıyı içeri alır. */}
        <Stack.Screen name="auth-callback" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !hasProfile}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasProfile}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

function RootLayout() {
  if (!isSupabaseConfigured) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Supabase ayarlanmamış</Text>
        <Text style={styles.body}>
          {
            "apps/mobile/.env dosyasına EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY değerlerini ekleyip Expo'yu yeniden başlat."
          }
        </Text>
      </View>
    );
  }

  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { color: colors.text, fontSize: 20, fontWeight: "700", marginBottom: 8 },
  body: { color: colors.textMuted, fontSize: 15, textAlign: "center", lineHeight: 22 },
});

// Sentry: yakalanmamış hatalar ve çökmeler (anahtar yoksa etkisiz).
export default Sentry.wrap(RootLayout);
