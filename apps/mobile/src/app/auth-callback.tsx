import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/form";
import { colors } from "@/constants/colors";
import { logError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

/**
 * E-posta onay linkinin döndüğü ekran: ?code=… ile oturumu açar.
 * Başarılıysa AuthProvider oturumu görür ve kullanıcı otomatik olarak uygulamaya yönlenir.
 */
export default function AuthCallback() {
  // type=recovery: şifre sıfırlama bağlantısı; oturum açılınca yeni şifre ekranına gidilir.
  const params = useLocalSearchParams<{ code?: string; error_description?: string; type?: string }>();
  const [error, setError] = useState<string | null>(params.error_description ?? null);

  useEffect(() => {
    if (!params.code) return;
    supabase.auth
      .exchangeCodeForSession(params.code)
      .then(({ error }) => {
        if (!error && params.type === "recovery") {
          router.replace("/new-password");
          return;
        }
        if (error) {
          setError(t("authCallback.invalidLink"));
        }
      })
      .catch((e) => {
        // Ağ hatası: sonsuza kadar "yükleniyor"da kalmasın.
        logError(e, "authCallback.exchange");
        setError(t("common.errorGeneric"));
      });
  }, [params.code, params.type]);

  if (error || !params.code) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t("authCallback.failedTitle")}</Text>
        <Text style={styles.body}>{error ?? t("authCallback.missingLink")}</Text>
        <View style={styles.button}>
          <Button title={t("signIn.backToSignIn")} onPress={() => router.replace("/sign-in")} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.body}>{t("authCallback.confirming")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  title: { color: colors.text, fontSize: 20, fontWeight: "800" },
  body: { color: colors.textMuted, fontSize: 15, textAlign: "center", lineHeight: 22 },
  button: { alignSelf: "stretch", marginTop: 12 },
});
