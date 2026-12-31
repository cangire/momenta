import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { LegalLink } from "@/components/legal-links";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Sürüm: şartlar önemli ölçüde değişince yeniden onay istenir (v2: uygunsuz içeriğe sıfır tolerans maddesi). */
const KEY = "momenta.termsAccepted.v2";

/** Onay durumu (cihazda hatırlanır; bir kez onaylayan tekrar işaretlemek zorunda kalmaz). */
export function useTermsAccepted(): [boolean, (v: boolean) => void] {
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => setAccepted(v === "1"))
      .catch(() => {});
  }, []);
  const set = (v: boolean) => {
    setAccepted(v);
    (v ? AsyncStorage.setItem(KEY, "1") : AsyncStorage.removeItem(KEY)).catch(() => {});
  };
  return [accepted, set];
}

/**
 * Giriş / kayıt öncesi zorunlu onay (Apple 1.2): Kullanım Şartları (uygunsuz içeriğe ve taciz eden kullanıcılara
 * sıfır tolerans), Gizlilik Politikası ve KVKK. İşaretlenmeden e-posta, Google ya da Apple ile devam edilemez.
 */
export function TermsConsent({ accepted, onChange }: { accepted: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onChange(!accepted)}
        hitSlop={8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
        accessibilityLabel={t("signIn.termsCheckbox")}
        testID="terms-checkbox"
        style={[styles.box, accepted && styles.boxOn]}
      >
        {accepted ? <Ionicons name="checkmark" size={15} color={colors.bg} /> : null}
      </Pressable>
      <Text style={styles.text}>
        <LegalLink doc="terms" />
        {t("signIn.termsA")}
        <LegalLink doc="privacy" />
        {t("signIn.termsB")}
        <LegalLink doc="kvkk" />
        {t("signIn.termsC")}
        <Text style={styles.strong}>{t("signIn.termsZero")}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { flex: 1, color: colors.textMuted, fontSize: 12.5, lineHeight: 18 },
  // Aynı ton, yalnızca kalın: parlak renkte onay cümlesinin önüne geçiyordu.
  strong: { fontWeight: "700" },
});
