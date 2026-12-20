import { StyleSheet, Text, View, type TextStyle } from "react-native";

import { LegalLinks } from "@/components/legal-links";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { legalData } from "@/lib/legal";

/**
 * Ödeme öncesi bilgilendirme (mesafeli satış ön bilgilendirmesi): satıcı kimliği ve iletişim, fiyata vergilerin dahil
 * olduğu, hizmetin hemen başladığı, iade yolu ve şikâyet başvuru yerleri. Üyelik ve öne çıkarma ödemelerinin yanında
 * gösterilir; aynı maddeler Kullanım Şartları'nda da var.
 */
export function PurchaseInfo({ style, links = true }: { style?: TextStyle; links?: boolean }) {
  const { controller, contact } = legalData();
  return (
    <View style={styles.box} testID="purchase-info">
      <Text style={[styles.text, style]}>{t("purchaseInfo.seller", { controller, contact })}</Text>
      <Text style={[styles.text, style]}>{t("purchaseInfo.terms")}</Text>
      <Text style={[styles.text, style]}>{t("purchaseInfo.complaints", { contact })}</Text>
      {links ? <LegalLinks style={{ ...styles.text, ...style }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  text: { color: colors.textMuted, fontSize: 12, lineHeight: 17, textAlign: "center" },
});
