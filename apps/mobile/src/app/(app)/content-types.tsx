import { MEDIA_TYPES, type MediaType } from "@momenta/shared";
import { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { saveHiddenTypes } from "@/lib/content-types";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { useAuth } from "@/providers/auth-provider";

/**
 * İlgilendiğim türler: kapatılan türler (ör. manga, müzik) arama, keşif, ana sayfa rafları ve önerilerde gelmez.
 * Kütüphanedeki kayıtlar silinmez. Değişiklik hemen kaydedilir.
 */
export default function ContentTypesScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const [hidden, setHidden] = useState<Set<string>>(
    () => new Set(profile?.hidden_types ?? []),
  );

  async function toggle(type: MediaType, on: boolean) {
    if (!session) return;
    const next = new Set(hidden);
    if (on) next.delete(type);
    else next.add(type);
    // En az bir tür açık kalmalı.
    if (next.size >= MEDIA_TYPES.length) {
      Alert.alert(t("contentTypes.keepOne"));
      return;
    }
    const before = hidden;
    setHidden(next);
    try {
      await saveHiddenTypes(session.user.id, [...next]);
      await refreshProfile();
    } catch {
      setHidden(before);
      Alert.alert(t("contentTypes.saveFailed"));
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("contentTypes.lead")}</Text>
        <View style={styles.card}>
          {MEDIA_TYPES.map((type, i) => (
            <View key={type} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.label}>{mediaTypeLabels()[type]}</Text>
              <Switch testID={`type-${type}`}
                value={!hidden.has(type)}
                onValueChange={(v) => toggle(type, v)}
                trackColor={{ true: colors.accent }}
              />
            </View>
          ))}
        </View>
        <Text style={styles.note}>{t("contentTypes.note")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingTop: HEADER_SPACE + 10, gap: 14 },
  lead: { color: colors.textSoft, fontSize: 15, lineHeight: 21 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  label: { color: colors.text, fontSize: 16, fontWeight: "600" },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
});
