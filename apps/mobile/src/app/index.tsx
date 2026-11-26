import { MEDIA_TYPES, MEDIA_TYPE_LABELS_TR } from "@momenta/shared";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <Text style={styles.title}>Momenta</Text>
      <Text style={styles.subtitle}>İzlediğin, oynadığın, okuduğun her şey tek yerde.</Text>
      <View style={styles.chips}>
        {MEDIA_TYPES.map((type) => (
          <View key={type} style={styles.chip}>
            <Text style={styles.chipText}>{MEDIA_TYPE_LABELS_TR[type]}</Text>
          </View>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0E0E12", padding: 24, justifyContent: "center" },
  title: { color: "#FFFFFF", fontSize: 40, fontWeight: "800" },
  subtitle: { color: "#A1A1AA", fontSize: 16, marginTop: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 24 },
  chip: { backgroundColor: "#1F1F27", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { color: "#E4E4E7", fontSize: 14, fontWeight: "600" },
});
