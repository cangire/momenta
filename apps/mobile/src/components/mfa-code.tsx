import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, ErrorText, TextField } from "@/components/form";
import { enterCode, type MfaError } from "@/lib/admin-access";
import { t } from "@/lib/i18n";

/** Doğrulama uygulamasındaki 6 haneli kod. `factorId` yalnızca kurulumda verilir. */
export function MfaCode({ factorId, onDone }: { factorId?: string; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MfaError | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const e = await enterCode(code, factorId).catch(() => "errOther" as const);
    setBusy(false);
    if (!e) return onDone();
    setError(e);
    setCode("");
  }

  return (
    <View style={styles.wrap}>
      <TextField
        placeholder={t("adminMfa.code")}
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        accessibilityLabel={t("adminMfa.code")}
        onSubmitEditing={() => code.length === 6 && submit()}
      />
      <ErrorText>{error && t(`adminMfa.${error}`)}</ErrorText>
      <Button title={t("adminMfa.verify")} onPress={submit} loading={busy} disabled={code.length !== 6} />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 12 } });
