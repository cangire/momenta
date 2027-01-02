import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import {
  bandFromBirthYear,
  MIN_AGE,
  parseBirthYear,
  requestSystemAge,
  saveAgeBand,
  systemAgeAvailable,
} from "@/lib/age";
import { t } from "@/lib/i18n";
import { deleteAccount } from "@/lib/profile";
import { useAuth } from "@/providers/auth-provider";

/**
 * Yaş kapısı: Momenta 13 yaş ve üzeri içindir. Önce sistemden yaş aralığı istenir (iOS 26+ Apple, Android Google Play;
 * yalnızca "13+ / 13 altı" bilgisi gelir, doğum tarihi gelmez). Sistem sinyali yoksa ya da paylaşılmazsa doğum yılı
 * sorulur. 13 yaş altı hesaplar uygulamayı kullanamaz (sunucu da sosyal içerik oluşturmayı engeller).
 */
export default function AgeCheckScreen() {
  const { profile, refreshProfile, signOut } = useAuth();
  const [askYear, setAskYear] = useState(!systemAgeAvailable());
  const [year, setYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = profile?.age_band === "under13";

  async function save(band: "13+" | "under13", source: "apple" | "google" | "self") {
    await saveAgeBand(band, source);
    await refreshProfile();
  }

  async function verifyWithSystem() {
    setBusy(true);
    setError(null);
    try {
      const res = await requestSystemAge();
      if (res) await save(res.band, res.source);
      else setAskYear(true);
    } catch {
      setError(t("ageCheck.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function submitYear() {
    const y = parseBirthYear(year);
    if (y === null) {
      setError(t("ageCheck.badYear"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await save(bandFromBirthYear(y), "self");
    } catch {
      setError(t("ageCheck.failed"));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    Alert.alert(t("ageCheck.deleteTitle"), t("ageCheck.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("ageCheck.delete"),
        style: "destructive",
        onPress: () =>
          deleteAccount()
            .then(() => signOut())
            .catch(() => setError(t("ageCheck.failed"))),
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Ionicons name={blocked ? "lock-closed" : "shield-checkmark"} size={44} color={colors.accent} />
        {blocked ? (
          <>
            <Text style={styles.title}>{t("ageCheck.blockedTitle")}</Text>
            <Text style={styles.body}>{t("ageCheck.blockedBody", { age: MIN_AGE })}</Text>
            <ErrorText>{error}</ErrorText>
            <Button title={t("settings.signOut")} onPress={signOut} />
            <Button variant="ghost" title={t("ageCheck.delete")} onPress={confirmDelete} />
          </>
        ) : (
          <>
            <Text style={styles.title}>{t("ageCheck.title")}</Text>
            <Text style={styles.body}>{t("ageCheck.body", { age: MIN_AGE })}</Text>
            {askYear ? (
              <View style={styles.form}>
                <Text style={styles.label}>{t("ageCheck.yearLabel")}</Text>
                <TextField
                  placeholder={t("ageCheck.yearPlaceholder")}
                  value={year}
                  onChangeText={(v) => setYear(v.replace(/\D/g, "").slice(0, 4))}
                  keyboardType="number-pad"
                  maxLength={4}
                />
                <Text style={styles.note}>{t("ageCheck.yearNote")}</Text>
                <ErrorText>{error}</ErrorText>
                <Button title={t("common.continue")} onPress={submitYear} loading={busy} />
              </View>
            ) : (
              <View style={styles.form}>
                <Text style={styles.note}>{t("ageCheck.systemNote")}</Text>
                <ErrorText>{error}</ErrorText>
                <Button title={t("ageCheck.verify")} onPress={verifyWithSystem} loading={busy} />
              </View>
            )}
            <Button variant="ghost" title={t("settings.signOut")} onPress={signOut} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, padding: 24, justifyContent: "center", gap: 12 },
  title: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  body: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  form: { gap: 10, marginTop: 8 },
  label: { color: colors.text, fontSize: 14, fontWeight: "700" },
  note: { color: colors.textSoft, fontSize: 12, lineHeight: 17 },
});
