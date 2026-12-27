import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";

/** İlerleme kartında "bitirdin" hâli: düğmenin yerinde, belirgin. */
export function FinishedBanner({ title, sub }: { title: string; sub?: string | null }) {
  return (
    <View style={styles.box}>
      <Ionicons name="checkmark-circle" size={30} color="#34D399" />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#34D399",
    backgroundColor: "rgba(52,211,153,0.14)",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  texts: { flex: 1, gap: 2 },
  title: { color: "#34D399", fontSize: 18, fontWeight: "800" },
  sub: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
});
