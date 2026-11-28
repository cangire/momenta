import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

/** Destekçi rozeti: profilde adın yanında. */
export function SupporterBadge() {
  return (
    <View style={styles.badge} accessibilityLabel="Destekçi">
      <Ionicons name="heart" size={11} color="#000" />
      <Text style={styles.text}>Destekçi</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FBBF24",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  text: { color: "#000", fontSize: 11, fontWeight: "800" },
});
