import { MEDIA_TYPES, MEDIA_TYPE_LABELS_TR } from "@momenta/shared";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/form";
import { colors } from "@/constants/colors";
import { useAuth } from "@/providers/auth-provider";

export default function HomeScreen() {
  const { profile, signOut } = useAuth();

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <Text style={styles.title}>Merhaba, {profile?.display_name ?? profile?.username}</Text>
      <Text style={styles.subtitle}>İzlediğin, oynadığın, okuduğun her şey tek yerde.</Text>
      <View style={styles.chips}>
        {MEDIA_TYPES.map((type) => (
          <View key={type} style={styles.chip}>
            <Text style={styles.chipText}>{MEDIA_TYPE_LABELS_TR[type]}</Text>
          </View>
        ))}
      </View>
      <View style={styles.footer}>
        <Button variant="ghost" title="Çıkış yap" onPress={signOut} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: 24, justifyContent: "center" },
  title: { color: colors.text, fontSize: 32, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 24 },
  chip: { backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { color: colors.textSoft, fontSize: 14, fontWeight: "600" },
  footer: { marginTop: 40 },
});
