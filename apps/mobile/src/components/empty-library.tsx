import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Boş kütüphane: yeni kullanıcıya hızlı başlangıç (canlandırmalı rehber, zevk seçimi, film / dizi ve müzik geçmişini aktarma). */
export function EmptyLibrary() {
  const actions = [
    // Yazı okumadan görmek isteyene: canlandırmalı rehber, kütüphane konusu açık.
    { href: "/guide?topic=library", icon: "play-circle", color: colors.ok, label: t("library.startGuide") },
    { href: "/taste", icon: "heart", color: colors.accent, label: t("library.startTaste") },
    { href: "/video-import", icon: "film", color: "#E50914", label: t("library.importVideo") },
    { href: "/music-import", icon: "musical-notes", color: "#1DB954", label: t("library.importMusic") },
  ] as const;
  return (
    <View style={styles.box} testID="library-empty">
      <Text style={styles.message}>{t("library.empty")}</Text>
      {actions.map((a) => (
        <Link key={a.href} href={a.href} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View style={styles.card}>
              <Ionicons name={a.icon} size={22} color={a.color} />
              <Text style={styles.label}>{a.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, marginBottom: 8 },
  message: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 24,
    marginBottom: 6,
    textAlign: "center",
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  label: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
});
