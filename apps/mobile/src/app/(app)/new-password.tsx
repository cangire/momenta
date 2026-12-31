import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { authErrorTr, isLeakedPassword } from "@/lib/auth-errors";
import { t } from "@/lib/i18n";
import { signOutOtherDevices } from "@/lib/sessions";
import { supabase } from "@/lib/supabase";

const rules = () => [
  { label: t("newPassword.ruleLength"), problem: t("newPassword.ruleLengthProblem"), ok: (p: string) => p.length >= 8 },
  {
    label: t("newPassword.ruleLetter"),
    problem: t("newPassword.ruleLetterProblem"),
    ok: (p: string) => /\p{L}/u.test(p),
  },
  { label: t("newPassword.ruleDigit"), problem: t("newPassword.ruleDigitProblem"), ok: (p: string) => /\d/.test(p) },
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
    const failed = rules().find((r) => !r.ok(password));
    if (failed) {
      setError(failed.problem);
      return;
    }
    if (password !== again) {
      setError(t("newPassword.mismatch"));
      return;
    }
    setSaving(true);
    const { error: e } = await supabase.auth.updateUser({ password });
    if (!e) await signOutOtherDevices().catch(() => {});
    setSaving(false);
    if (e) {
      if (isLeakedPassword(e)) setError(authErrorTr(e));
      else
        setError(/different from the old/i.test(e.message) ? t("newPassword.sameAsOld") : t("newPassword.saveFailed"));
      return;
    }
    Alert.alert(t("newPassword.doneTitle"), t("newPassword.doneBody"));
    router.replace("/");
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, headerTitle: t("newPassword.title"), headerTransparent: true }} />
      <View style={styles.form}>
        <TextField
          placeholder={t("newPassword.newPassword")}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          value={password}
          onChangeText={setPassword}
        />
        <TextField
          placeholder={t("newPassword.again")}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          value={again}
          onChangeText={setAgain}
          onSubmitEditing={save}
        />
        {password ? (
          <View style={styles.rules}>
            {rules().map((r) => (
              <Text key={r.label} style={[styles.rule, r.ok(password) && styles.ruleOk]}>
                {r.ok(password) ? "✓" : "•"} {r.label}
              </Text>
            ))}
          </View>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button title={t("common.save")} onPress={save} loading={saving} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  form: { padding: 24, paddingTop: HEADER_SPACE + 10, gap: 12 },
  rules: { gap: 2, paddingHorizontal: 4 },
  rule: { color: colors.textMuted, fontSize: 12 },
  ruleOk: { color: colors.ok },
});
