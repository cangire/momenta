import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState, type ComponentType } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MfaCode } from "@/components/mfa-code";
import { colors } from "@/constants/colors";
import { getAdminAccess, type AdminAccess } from "@/lib/admin-access";
import { t } from "@/lib/i18n";

/**
 * Yönetim ekranı: iki adımlı giriş kuruluysa bu oturumda kod girilmeden ekran açılmaz. Asıl engel sunucuda
 * (is_admin); bağlantı yoksa ekran açılır ve kendi hatasını gösterir.
 */
export function withAdminGate(Screen: ComponentType) {
  return function AdminGated() {
    const [access, setAccess] = useState<AdminAccess | null | undefined>(undefined);
    useFocusEffect(
      useCallback(() => {
        let cancelled = false;
        getAdminAccess().then((a) => !cancelled && setAccess(a));
        return () => {
          cancelled = true;
        };
      }, []),
    );
    if (access === null || access === "ok" || access === "setup") return <Screen />;
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        {access === undefined ? (
          <ActivityIndicator color={colors.accent} />
        ) : access === "none" ? (
          <Text style={styles.text}>{t("adminMfa.notAdmin")}</Text>
        ) : (
          <View style={styles.wrap}>
            <Ionicons name="key" size={32} color={colors.accent} />
            <Text style={styles.text}>{t("adminMfa.codeLead")}</Text>
            <MfaCode onDone={() => setAccess("ok")} />
            <Text style={styles.note}>{t("adminMfa.others")}</Text>
          </View>
        )}
      </SafeAreaView>
    );
  };
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: 20, paddingTop: 130 },
  wrap: { gap: 14 },
  text: { color: colors.text, fontSize: 16, lineHeight: 22 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
});
