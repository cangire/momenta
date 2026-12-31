import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SeasonCard } from "@/components/season-card";
import { FinishedBanner } from "@/components/finished-banner";
import { Button } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { setOwnTheme } from "@/lib/own-season";
import { showError } from "@/lib/report-error";
import { getThemeChoice, resolveTheme, setThemeChoice, THEME_CHOICES, type ThemeChoice } from "@/lib/supporter-theme";
import { useAuth } from "@/providers/auth-provider";

/** Destekçi profil teması seçimi: her seçenek kendi görünüşüyle. Destekçi olmayan görür, seçince üyeliğe gider. */
export default function SupporterThemeScreen() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const supporter = !!profile?.is_supporter;
  const [choice, setChoice] = useState<ThemeChoice | null>(null);

  useEffect(() => {
    if (!userId || !supporter) return;
    let cancelled = false;
    getThemeChoice(userId).then((c) => !cancelled && setChoice(c));
    return () => {
      cancelled = true;
    };
  }, [userId, supporter]);

  async function pick(next: ThemeChoice) {
    if (!supporter) return router.push("/membership");
    if (!userId || next === choice) return;
    const before = choice;
    setChoice(next);
    try {
      await setThemeChoice(userId, next);
      setOwnTheme(userId, next);
    } catch (e) {
      setChoice(before);
      showError(e, "supporterTheme.save");
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("supporterTheme.lead")}</Text>
        <Text style={styles.sample}>{t("supporterTheme.sample")}</Text>
        <FinishedBanner
          title={t("libraryControls.done.watch")}
          sub={t("supporterTheme.sampleSub")}
          season={resolveTheme(choice ?? "auto")}
        />
        {THEME_CHOICES.map((c) => (
          <Pressable
            key={c}
            onPress={() => pick(c)}
            accessibilityRole="radio"
            accessibilityState={{ checked: c === choice }}
            accessibilityLabel={t(`supporterTheme.${c}`)}
          >
            <SeasonCard season={resolveTheme(c)}>
              <View style={[styles.row, c === "off" && styles.plain]}>
                <Ionicons
                  name={c === choice ? "radio-button-on" : "radio-button-off"}
                  size={22}
                  color={c === choice ? colors.accent : colors.textMuted}
                />
                <Text style={styles.name}>{t(`supporterTheme.${c}`)}</Text>
              </View>
            </SeasonCard>
          </Pressable>
        ))}
        {!supporter ? <Button title={t("supporterTheme.become")} onPress={() => router.push("/membership")} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 6 },
  lead: { color: colors.textMuted, fontSize: 14, marginBottom: 6 },
  sample: { color: colors.textMuted, fontSize: 13, fontWeight: "700", marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  plain: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginTop: 10,
    minHeight: 74,
    marginBottom: 10,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: "700" },
});
