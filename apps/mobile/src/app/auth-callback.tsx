import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/form";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";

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
    supabase.auth.exchangeCodeForSession(params.code).then(({ error }) => {
      if (!error && params.type === "recovery") {
        router.replace("/new-password");
        return;
      }
      if (error) {
        setError(
          "Bu onay linki geçersiz ya da süresi dolmuş. Linki kayıt olduğun telefonda açtığından emin ol " +
            "veya giriş yapmayı dene.",
        );
      }
    });
  }, [params.code, params.type]);

  if (error || !params.code) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>E-posta onaylanamadı</Text>
        <Text style={styles.body}>{error ?? "Onay linki eksik."}</Text>
        <View style={styles.button}>
          <Button title="Giriş ekranına dön" onPress={() => router.replace("/sign-in")} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.body}>E-postan onaylanıyor…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  title: { color: colors.text, fontSize: 20, fontWeight: "800" },
  body: { color: colors.textMuted, fontSize: 15, textAlign: "center", lineHeight: 22 },
  button: { alignSelf: "stretch", marginTop: 12 },
});
