import { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { getPaymentsOpen } from "@/lib/payments";
import { showError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";

/** Yönetici: abonelik ve ücretli öne çıkarma satışını uzaktan aç / kapat. */
export function AdminPayments() {
  const [open, setOpen] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPaymentsOpen().then((o) => !cancelled && setOpen(o));
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(next: boolean) {
    setOpen(next);
    const { error } = await supabase.rpc("admin_set_payments_open", { p_open: next });
    if (error) {
      setOpen(!next);
      showError(error, "adminPayments.toggle");
    }
  }

  if (open === null) return null;
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Text style={styles.title}>{t("adminMembers.payments")}</Text>
        <Text style={styles.note}>{open ? t("adminMembers.paymentsOn") : t("adminMembers.paymentsOff")}</Text>
      </View>
      <Switch value={open} onValueChange={toggle} accessibilityLabel={t("adminMembers.payments")} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
});
