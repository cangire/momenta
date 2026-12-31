import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { MfaCode } from "@/components/mfa-code";
import { colors } from "@/constants/colors";
import {
  getAdminAccess,
  removeMfa,
  startEnrollment,
  type AdminAccess,
  type Enrollment,
  type MfaError,
} from "@/lib/admin-access";
import { t } from "@/lib/i18n";

/** Yöneticinin iki adımlı girişi: kur, bu oturumda kodu gir, kapat. */
export default function AdminSecurityScreen() {
  const [access, setAccess] = useState<AdminAccess | null | undefined>(undefined);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [error, setError] = useState<MfaError | "noApp" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAdminAccess().then((a) => !cancelled && setAccess(a));
    return () => {
      cancelled = true;
    };
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const r = await startEnrollment().catch(() => "errOther" as const);
    setBusy(false);
    if (typeof r === "string") setError(r);
    else setEnrollment(r);
  }

  function done() {
    setEnrollment(null);
    setError(null);
    setAccess("ok");
  }

  function confirmRemove() {
    Alert.alert(t("adminMfa.removeTitle"), t("adminMfa.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("adminMfa.remove"),
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          const e = await removeMfa().catch(() => "errOther" as const);
          setBusy(false);
          setError(e);
          if (!e) setAccess("setup");
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {access === undefined ? (
          <ActivityIndicator color={colors.accent} />
        ) : access === "none" ? (
          <Text style={styles.text}>{t("adminMfa.notAdmin")}</Text>
        ) : access === "code" ? (
          <>
            <Text style={styles.text}>{t("adminMfa.codeLead")}</Text>
            <MfaCode onDone={done} />
            <Text style={styles.note}>{t("adminMfa.others")}</Text>
          </>
        ) : access === "ok" ? (
          <>
            <View style={styles.on}>
              <Ionicons name="shield-checkmark" size={22} color={colors.accent} />
              <Text style={[styles.text, styles.flex]}>{t("adminMfa.on")}</Text>
            </View>
            <Text style={styles.note}>{t("adminMfa.onNote")}</Text>
            <Button title={t("adminMfa.remove")} variant="ghost" onPress={confirmRemove} loading={busy} />
          </>
        ) : enrollment ? (
          <>
            <Text style={styles.text}>{t("adminMfa.step1")}</Text>
            {Platform.OS === "web" ? (
              <>
                <Text style={styles.note}>{t("adminMfa.scan")}</Text>
                <Image source={enrollment.qr} style={styles.qr} contentFit="contain" />
              </>
            ) : (
              <Button
                title={t("adminMfa.openApp")}
                onPress={() => Linking.openURL(enrollment.uri).catch(() => setError("noApp"))}
              />
            )}
            <Text style={styles.note}>{t("adminMfa.key")}</Text>
            <Text style={styles.key} selectable>
              {enrollment.secret}
            </Text>
            <Text style={styles.note}>{t("adminMfa.keepKey")}</Text>
            <Text style={styles.text}>{t("adminMfa.step2")}</Text>
            <MfaCode factorId={enrollment.id} onDone={done} />
            <Text style={styles.note}>{t("adminMfa.others")}</Text>
          </>
        ) : (
          <>
            <Text style={styles.text}>{t("adminMfa.lead")}</Text>
            <Button title={t("adminMfa.setup")} onPress={start} loading={busy} disabled={access === null} />
            {access === null ? <ErrorText>{t("adminMfa.errOther")}</ErrorText> : null}
          </>
        )}
        <ErrorText>{error && t(`adminMfa.${error}`)}</ErrorText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 130, paddingBottom: 40, gap: 14 },
  flex: { flex: 1 },
  text: { color: colors.text, fontSize: 16, lineHeight: 22 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  on: { flexDirection: "row", alignItems: "center", gap: 10 },
  // Kod okunabilsin diye her görünümde beyaz zemin.
  qr: { width: 200, height: 200, backgroundColor: "#fff", borderRadius: 8 },
  key: { color: colors.text, fontSize: 16, letterSpacing: 1, fontWeight: "700" },
});
