import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { showError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";

interface CostRow {
  day: string;
  fn: string;
  model: string;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}
interface TopUser {
  username: string;
  calls: number;
  cost_usd: number;
}

interface AiStatus {
  paused: boolean;
  spent_today: number;
  budget: number;
  hard_limit: number;
}

const usd = (v: number) => `$${v < 1 ? v.toFixed(3) : v.toFixed(2)}`;
const istanbulDay = (ms: number) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });

/** Yönetici: yapay zekâ maliyeti (son 30 gün): bugün / 7 gün / 30 gün, özellik bazında, en çok harcayanlar. */
export function AdminAiCosts() {
  const [rows, setRows] = useState<CostRow[] | null>(null);
  const [top, setTop] = useState<TopUser[]>([]);
  const [budget, setBudget] = useState<number | null>(null);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [now, setNow] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      supabase.rpc("admin_ai_costs", { p_days: 30 }).then(({ data }) => setRows((data as CostRow[]) ?? []));
      supabase.rpc("admin_ai_top_users", { p_days: 7 }).then(({ data }) => setTop((data as TopUser[]) ?? []));
      supabase
        .from("app_config")
        .select("value")
        .eq("key", "ai_daily_budget_usd")
        .maybeSingle()
        .then(({ data }) => setBudget(data ? Number(data.value) : null));
      supabase.rpc("admin_ai_status").then(
        ({ data }) => setStatus(((data as AiStatus[] | null) ?? [])[0] ?? null),
        () => {},
      );
    }, []),
  );

  function togglePaused(next: boolean) {
    if (!status) return;
    const prev = status;
    setStatus({ ...status, paused: next });
    supabase.rpc("admin_set_ai_paused", { p_paused: next }).then(
      ({ error }) => {
        if (error) {
          setStatus(prev);
          showError(error, "adminAi.pause");
        }
      },
      (e) => {
        setStatus(prev);
        showError(e, "adminAi.pause");
      },
    );
  }

  if (!rows || !now) return null;
  const today = istanbulDay(now);
  const since = (days: number) => {
    const from = istanbulDay(now - (days - 1) * 86400_000);
    return rows.filter((r) => r.day >= from);
  };
  const sum = (rs: CostRow[]) => rs.reduce((s, r) => s + Number(r.cost_usd), 0);
  const byFn = new Map<string, { calls: number; cost: number; model: string }>();
  for (const r of since(7)) {
    const cur = byFn.get(r.fn) ?? { calls: 0, cost: 0, model: r.model };
    byFn.set(r.fn, { calls: cur.calls + Number(r.calls), cost: cur.cost + Number(r.cost_usd), model: r.model });
  }
  const fns = [...byFn.entries()].sort((a, b) => b[1].cost - a[1].cost);

  return (
    <View style={styles.box}>
      <Text style={styles.title}>{t("adminAi.title")}</Text>
      <View style={styles.tiles}>
        <Tile label={t("adminAi.today")} value={usd(sum(rows.filter((r) => r.day === today)))} />
        <Tile label={t("adminAi.week")} value={usd(sum(since(7)))} />
        <Tile label={t("adminAi.month")} value={usd(sum(rows))} />
      </View>
      {budget !== null ? <Text style={styles.note}>{t("adminAi.budget", { budget: usd(budget) })}</Text> : null}
      {status ? (
        <View style={styles.pauseBox}>
          <View style={styles.pauseRow}>
            <View style={styles.flex}>
              <Text style={styles.fn}>
                {t("adminAi.hardLimit", {
                  spent: usd(Number(status.spent_today)),
                  limit: usd(Number(status.hard_limit)),
                })}
              </Text>
              <Text style={styles.note}>{status.paused ? t("adminAi.paused") : t("adminAi.pauseNote")}</Text>
            </View>
            <Switch value={status.paused} onValueChange={togglePaused} accessibilityLabel={t("adminAi.pause")} />
          </View>
        </View>
      ) : null}
      <Text style={styles.sub}>{t("adminAi.byFunction")}</Text>
      {fns.length === 0 ? <Text style={styles.note}>{t("adminAi.empty")}</Text> : null}
      {fns.map(([fn, v]) => (
        <View key={fn} style={styles.line}>
          <Text style={styles.fn}>{fn}</Text>
          <Text style={styles.meta}>
            {v.model.replace("claude-", "")} · {v.calls}
          </Text>
          <Text style={styles.cost}>{usd(v.cost)}</Text>
        </View>
      ))}
      {top.length ? <Text style={styles.sub}>{t("adminAi.topUsers")}</Text> : null}
      {top.map((u) => (
        <View key={u.username} style={styles.line}>
          <Text style={styles.fn}>@{u.username}</Text>
          <Text style={styles.meta}>{u.calls}</Text>
          <Text style={styles.cost}>{usd(Number(u.cost_usd))}</Text>
        </View>
      ))}
      <Text style={styles.note}>{t("adminAi.note")}</Text>
    </View>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  flex: { flex: 1, gap: 2 },
  pauseBox: { padding: 12, borderRadius: 14, backgroundColor: colors.surface },
  pauseRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  sub: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: 4 },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, padding: 12, borderRadius: 14, backgroundColor: colors.surface, gap: 4 },
  tileValue: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  tileLabel: { color: colors.textMuted, fontSize: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  fn: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "600" },
  meta: { color: colors.textMuted, fontSize: 12 },
  cost: { color: colors.text, fontSize: 13, fontWeight: "800", minWidth: 60, textAlign: "right" },
});
