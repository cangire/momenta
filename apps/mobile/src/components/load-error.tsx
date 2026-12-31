import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { useOffline } from "@/lib/network-status";

/** Liste yüklenemedi: "hiç yok" gibi boş görünmesin. Bağlantı geri gelince kendiliğinden yeniden dener. */
export function LoadError({ onRetry, style }: { onRetry: () => void; style?: StyleProp<ViewStyle> }) {
  const offline = useOffline();
  const was = useRef(offline);
  useEffect(() => {
    if (was.current && !offline) onRetry();
    was.current = offline;
  }, [offline, onRetry]);

  return (
    <View style={[styles.box, style]} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{t("common.loadFailed")}</Text>
      <Pressable onPress={onRetry} style={styles.button} accessibilityRole="button" hitSlop={6}>
        <Ionicons name="refresh" size={16} color={colors.text} />
        <Text style={styles.buttonText}>{t("common.retry")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 12, paddingVertical: 24, paddingHorizontal: 16 },
  text: { color: colors.textMuted, fontSize: 14, textAlign: "center" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
