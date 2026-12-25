import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerf } from "@/lib/list-perf";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { withAdminGate } from "@/components/admin-gate";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

interface AdminRow {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  added_by: string | null;
}

/** Yöneticiler: listele, kullanıcı adıyla ekle, kaldır (kendini ve son yöneticiyi kaldırmak sunucuda engelli). */
function AdminTeamScreen() {
  const { session } = useAuth();
  const [rows, setRows] = useState<AdminRow[] | null>(null);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    supabase.rpc("admin_list").then(({ data, error }) => {
      if (error) setMessage({ ok: false, text: t("adminTeam.loadFailed") });
      else setRows((data as AdminRow[]) ?? []);
    });
  }, []);
  useFocusEffect(load);

  async function change(name: string, grant: boolean) {
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.rpc("admin_set", { p_username: name, p_grant: grant });
    setBusy(false);
    const codes = ["ok", "already", "not_found", "not_admin", "self", "last"] as const;
    const code = !error && codes.includes(data) ? (data as (typeof codes)[number]) : "error";
    const ok = code === "ok";
    setMessage({ ok, text: t(`adminTeam.result.${code}`, { username: name }) });
    if (ok) {
      if (grant) setUsername("");
      load();
    }
  }

  function confirmRemove(r: AdminRow) {
    Alert.alert(t("adminTeam.removeTitle"), t("adminTeam.removeBody", { username: r.username }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("adminTeam.remove"), style: "destructive", onPress: () => change(r.username, false) },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerf}
        data={rows ?? []}
        keyExtractor={(r) => r.user_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.lead}>{t("adminTeam.lead")}</Text>
            <TextField
              placeholder={t("adminTeam.usernamePlaceholder")}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Button
              title={t("adminTeam.add")}
              onPress={() => username.trim() && change(username.trim(), true)}
              loading={busy}
            />
            {message ? (
              message.ok ? (
                <Text style={styles.ok}>{message.text}</Text>
              ) : (
                <ErrorText>{message.text}</ErrorText>
              )
            ) : null}
            <Text style={styles.section}>{t("adminTeam.current")}</Text>
          </View>
        }
        ListEmptyComponent={rows === null ? <ActivityIndicator color={colors.accent} /> : undefined}
        renderItem={({ item: r }) => (
          <View style={styles.row}>
            <Ionicons name="shield-checkmark" size={18} color={colors.accent} />
            <View style={styles.info}>
              <Text style={styles.name}>{r.display_name || r.username}</Text>
              <Text style={styles.meta}>
                @{r.username}
                {r.added_by ? ` · ${t("adminTeam.addedBy", { username: r.added_by })}` : ""}
              </Text>
            </View>
            {r.user_id !== session?.user.id ? (
              <Pressable onPress={() => confirmRemove(r)} hitSlop={8} accessibilityLabel={t("adminTeam.remove")}>
                <Ionicons name="close-circle" size={22} color={colors.textMuted} />
              </Pressable>
            ) : (
              <Text style={styles.meta}>{t("adminTeam.you")}</Text>
            )}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

export default withAdminGate(AdminTeamScreen);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 10 },
  header: { gap: 10, marginBottom: 6 },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  ok: { color: colors.ok, fontSize: 13 },
  section: { color: colors.text, fontSize: 17, fontWeight: "800", marginTop: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
  info: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
