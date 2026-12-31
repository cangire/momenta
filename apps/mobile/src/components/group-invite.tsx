import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { groupInviteCode, shareGroupInvite } from "@/lib/group-invite";
import { t } from "@/lib/i18n";
import { showError } from "@/lib/report-error";

/** Gruba bağlantıyla davet: paylaşım menüsünü açar; kurucu eski bağlantıyı kapatıp yenileyebilir. */
export function GroupInvite({ groupId, name, canReset }: { groupId: string; name: string; canReset?: boolean }) {
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      showError(e, "groupInvite", t("groupInvite.failed"));
    } finally {
      setBusy(false);
    }
  }

  function confirmReset() {
    Alert.alert(t("groupInvite.resetTitle"), t("groupInvite.resetBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("groupInvite.reset"),
        style: "destructive",
        onPress: () =>
          run(async () => {
            await groupInviteCode(groupId, true);
            Alert.alert(t("groupInvite.resetDone"));
          }),
      },
    ]);
  }

  return (
    <View style={styles.box}>
      <Pressable
        onPress={() => run(() => shareGroupInvite(groupId, name))}
        disabled={busy}
        accessibilityRole="button"
        style={({ pressed }) => pressed && { opacity: 0.7 }}
      >
        <View style={styles.row}>
          {busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Ionicons name="link" size={22} color={colors.accent} />
          )}
          <View style={styles.flex}>
            <Text style={styles.title}>{t("groupInvite.action")}</Text>
            <Text style={styles.hint}>{t("groupInvite.hint")}</Text>
          </View>
          <Ionicons name="share-outline" size={20} color={colors.textMuted} />
        </View>
      </Pressable>
      {canReset ? (
        <Pressable onPress={confirmReset} disabled={busy} accessibilityRole="button" hitSlop={8} style={styles.reset}>
          <Text style={styles.resetText}>{t("groupInvite.reset")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.surface, borderRadius: 14, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  reset: { alignSelf: "flex-start", marginLeft: 34 },
  resetText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
});
