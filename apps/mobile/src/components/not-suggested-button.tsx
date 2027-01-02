import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { notSuggest, suggestAgain, useNotSuggested } from "@/lib/not-suggested";
import { showError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

/** İçerik sayfasında "Bunu bana önerme" / "Yeniden önerilebilsin" (basılı tutma menüsünü bilmeyenler için). */
export function NotSuggestedButton({ id, title }: { id: string; title: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const off = useNotSuggested().has(id);
  if (!userId) return null;
  const toggle = () =>
    (off ? suggestAgain(userId, id) : notSuggest(userId, { id, title })).catch((e) =>
      showError(e, "notSuggested.toggle", t("notSuggested.failed")),
    );
  return (
    <Pressable onPress={toggle} hitSlop={8} accessibilityRole="button">
      <View style={styles.row}>
        <Ionicons name={off ? "eye-outline" : "eye-off-outline"} size={16} color={colors.textMuted} />
        <Text style={styles.text}>{t(off ? "notSuggested.allow" : "notSuggested.action")}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  text: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
});
