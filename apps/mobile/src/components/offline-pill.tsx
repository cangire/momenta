import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { useOffline } from "@/lib/network-status";

/** Bağlantı yokken üstte küçük not; dokunmaları engellemez, bağlantı dönünce kaybolur. */
export function OfflinePill() {
  const offline = useOffline();
  const { top } = useSafeAreaInsets();
  if (!offline) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { top: top + 48 }]} accessibilityLiveRegion="polite">
      <View style={styles.pill}>
        <Ionicons name="cloud-offline-outline" size={14} color={colors.text} />
        <Text style={styles.text}>{t("common.offline")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  text: { color: colors.text, fontSize: 13, fontWeight: "600" },
});
