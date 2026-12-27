import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";

/** İlerleme kartında "bitirdin" hâli: düğmenin yerinde, belirgin. */
export function FinishedBanner({ title, sub }: { title: string; sub?: string | null }) {
  return (
    <View style={styles.box}>
      <Ionicons name="checkmark-circle" size={30} color={colors.ok} />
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
    borderColor: colors.ok,
    backgroundColor: colors.bg,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.ok, fontSize: 18, fontFamily: fonts.display },
  sub: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
});
