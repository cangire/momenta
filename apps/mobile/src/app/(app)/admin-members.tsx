import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerf } from "@/lib/list-perf";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { withAdminGate } from "@/components/admin-gate";
import { AdminPayments } from "@/components/admin-payments";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { formatDate, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

type Plan = "creator" | "supporter";
interface MemberRow {
  username: string;
  display_name: string | null;
  creator_until: string | null;
  supporter_until: string | null;
  creator_comp_until: string | null;
  supporter_comp_until: string | null;
  comp_by: string | null;
  comp_note: string | null;
}

/** Süre seçenekleri (gün); null = süresiz. */
const DURATIONS: (number | null)[] = [30, 90, 365, null];
const active = (d: string | null) => !!d && Date.parse(d) > Date.now();
// 50 yıldan uzun: süresiz verilmiş.
const forever = (d: string | null) => !!d && Date.parse(d) - Date.now() > 50 * 365 * 86400_000;

/**
 * Yönetici: kullanıcıya isteğe bağlı Üretici / Destekçi üyeliği ver ya da geri al. Satın alınan aboneliğe dokunmaz
 * (ayrı tutulur); geçerli üyelik ikisinden uzun olanıdır.
 */
function AdminMembersScreen() {
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  const [username, setUsername] = useState("");
  const [plan, setPlan] = useState<Plan>("creator");
  const [days, setDays] = useState<number | null>(30);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    supabase.rpc("admin_list_memberships").then(({ data, error }) => {
      if (error) setMessage({ ok: false, text: t("adminMembers.loadFailed") });
      else setRows((data as MemberRow[]) ?? []);
    });
  }, []);
  useFocusEffect(load);

  async function apply(name: string, p: Plan, grant: boolean) {
    if (!name.trim()) return;
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.rpc("admin_set_membership", {
      p_username: name.trim(),
      p_plan: p,
      p_grant: grant,
      p_days: days,
      p_note: note,
    });
    setBusy(false);
    if (error) setMessage({ ok: false, text: t("adminMembers.failed") });
    else if (data === "not_found") setMessage({ ok: false, text: t("adminMembers.notFound", { username: name }) });
    else {
      setMessage({ ok: true, text: grant ? t("adminMembers.granted") : t("adminMembers.revoked") });
      if (grant) {
        setUsername("");
        setNote("");
      }
      load();
    }
  }

  const untilText = (d: string | null) =>
    forever(d) ? t("adminMembers.forever") : t("adminMembers.until", { date: formatDate(d!) });

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerf}
        data={rows ?? []}
        keyExtractor={(r) => r.username}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <AdminPayments />
            <Text style={styles.lead}>{t("adminMembers.lead")}</Text>
            <TextField
              placeholder={t("adminTeam.usernamePlaceholder")}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.chips}>
              {(["creator", "supporter"] as Plan[]).map((p) => (
                <Pressable key={p} onPress={() => setPlan(p)} style={[styles.chip, plan === p && styles.chipOn]}>
                  <Text style={styles.chipText}>{t(`membership.${p}`)}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.chips}>
              {DURATIONS.map((d) => (
                <Pressable
                  key={String(d)}
                  onPress={() => setDays(d)}
                  style={[styles.chip, days === d && styles.chipOn]}
                >
                  <Text style={styles.chipText}>
                    {d === null ? t("adminMembers.forever") : t("adminMembers.days", { count: d })}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField placeholder={t("adminMembers.notePlaceholder")} value={note} onChangeText={setNote} maxLength={200} />
            <Button title={t("adminMembers.grant")} onPress={() => apply(username, plan, true)} loading={busy} />
            {message ? (
              message.ok ? (
                <Text style={styles.ok}>{message.text}</Text>
              ) : (
                <ErrorText>{message.text}</ErrorText>
              )
            ) : null}
            <Text style={styles.section}>{t("adminMembers.current")}</Text>
          </View>
        }
        ListEmptyComponent={
          rows === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Text style={styles.empty}>{t("adminMembers.empty")}</Text>
          )
        }
        renderItem={({ item: r }) => (
          <View style={styles.row}>
            <Text style={styles.name}>
              {r.display_name || r.username} <Text style={styles.meta}>@{r.username}</Text>
            </Text>
            {(["creator", "supporter"] as Plan[]).map((p) => {
              const paid = p === "creator" ? r.creator_until : r.supporter_until;
              const comp = p === "creator" ? r.creator_comp_until : r.supporter_comp_until;
              if (!active(paid) && !active(comp)) return null;
              return (
                <View key={p} style={styles.planRow}>
                  <Ionicons name={p === "creator" ? "color-palette" : "heart"} size={15} color={colors.accent} />
                  <Text style={styles.planText}>
                    {t(`membership.${p}`)}
                    {active(paid) ? ` · ${t("adminMembers.paid")} ${untilText(paid)}` : ""}
                    {active(comp) ? ` · ${t("adminMembers.gift")} ${untilText(comp)}` : ""}
                  </Text>
                  {active(comp) ? (
                    <Pressable onPress={() => apply(r.username, p, false)} hitSlop={8}>
                      <Text style={styles.revoke}>{t("adminMembers.revoke")}</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
            {r.comp_note || r.comp_by ? (
              <Text style={styles.meta}>
                {[r.comp_by ? t("adminTeam.addedBy", { username: r.comp_by }) : null, r.comp_note]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            ) : null}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

export default withAdminGate(AdminMembersScreen);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 10 },
  header: { gap: 10, marginBottom: 6 },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  ok: { color: colors.ok, fontSize: 13 },
  section: { color: colors.text, fontSize: 17, fontWeight: "800", marginTop: 10 },
  empty: { color: colors.textMuted, fontSize: 14 },
  row: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 6 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, fontWeight: "400" },
  planRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  planText: { flex: 1, color: colors.text, fontSize: 13 },
  revoke: { color: colors.danger, fontSize: 13, fontWeight: "700" },
});
