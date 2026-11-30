import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";

const RULES = [
  { label: "En az 8 karakter", ok: (p: string) => p.length >= 8 },
  { label: "En az bir harf", ok: (p: string) => /\p{L}/u.test(p) },
  { label: "En az bir rakam", ok: (p: string) => /\d/.test(p) },
];

/**
 * Yeni şifre: şifre sıfırlama bağlantısıyla gelinince (oturum açılmış olarak) ya da ayarlardan şifre değiştirirken.
 */
export default function NewPasswordScreen() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const failed = RULES.find((r) => !r.ok(password));
    if (failed) {
      setError(`Şifre: ${failed.label.toLocaleLowerCase("tr")} olmalı.`);
      return;
    }
    if (password !== again) {
      setError("Şifreler aynı değil.");
      return;
    }
    setSaving(true);
    const { error: e } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (e) {
      setError(
        /different from the old/i.test(e.message) ? "Yeni şifre eskisiyle aynı olamaz." : "Kaydedilemedi, tekrar dene.",
      );
      return;
    }
    Alert.alert("Şifren değişti", "Bundan sonra yeni şifrenle giriş yapabilirsin.");
    router.replace("/");
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, headerTitle: "Yeni şifre", headerTransparent: true }} />
      <View style={styles.form}>
        <TextField
          placeholder="Yeni şifre"
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          value={password}
          onChangeText={setPassword}
        />
        <TextField
          placeholder="Yeni şifre (tekrar)"
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          value={again}
          onChangeText={setAgain}
          onSubmitEditing={save}
        />
        {password ? (
          <View style={styles.rules}>
            {RULES.map((r) => (
              <Text key={r.label} style={[styles.rule, r.ok(password) && styles.ruleOk]}>
                {r.ok(password) ? "✓" : "•"} {r.label}
              </Text>
            ))}
          </View>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button title="Kaydet" onPress={save} loading={saving} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  form: { padding: 24, paddingTop: 110, gap: 12 },
  rules: { gap: 2, paddingHorizontal: 4 },
  rule: { color: colors.textMuted, fontSize: 12 },
  ruleOk: { color: "#22C55E" },
});
