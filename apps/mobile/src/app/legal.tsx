import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { legalData, legalDoc, type LegalDocId } from "@/lib/legal";

/**
 * Yasal metinler (gizlilik politikası, kullanım şartları, KVKK aydınlatma metni). Oturum gerekmez: kayıt ekranından da
 * açılır. Metinler constants/legal.json'dan; aynı kaynaktan web sürümü üretilir (scripts/build-legal.mjs).
 */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const id: LegalDocId = doc === "terms" || doc === "kvkk" ? doc : "privacy";
  const d = legalDoc(id);

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.bar}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.barTitle} numberOfLines={1}>
          {d.title}
        </Text>
        <View style={styles.barSide} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.updated}>{t("legal.updated", { date: legalData().updated })}</Text>
        {d.sections.map((s) => (
          <View key={s.h} style={styles.section}>
            <Text style={styles.h}>{s.h}</Text>
            {s.p.map((p, i) => (
              <Text key={i} style={styles.p}>
                {p}
              </Text>
            ))}
          </View>
        ))}
        <View style={styles.others}>
          {(["privacy", "terms", "kvkk"] as const)
            .filter((x) => x !== id)
            .map((x) => (
              <Pressable key={x} onPress={() => router.setParams({ doc: x })} hitSlop={6}>
                <Text style={styles.link}>{legalDoc(x).title}</Text>
              </Pressable>
            ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  barTitle: { flex: 1, color: colors.text, fontSize: 17, fontWeight: "800", textAlign: "center" },
  barSide: { width: 26 },
  content: { padding: 20, paddingBottom: 48, gap: 18 },
  updated: { color: colors.textMuted, fontSize: 12 },
  section: { gap: 8 },
  h: { color: colors.text, fontSize: 16, fontWeight: "800" },
  p: { color: colors.textSoft, fontSize: 14, lineHeight: 21 },
  others: { flexDirection: "row", flexWrap: "wrap", gap: 16, marginTop: 8 },
  link: { color: colors.accent, fontSize: 14, fontWeight: "700" },
});
