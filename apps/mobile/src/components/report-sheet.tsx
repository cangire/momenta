import { useState } from "react";
import { Modal, StyleSheet, Text, TextInput, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { markBlocked } from "@/lib/blocked-store";
import { REPORT_REASONS, blockUser, report, type ReportTarget } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

/** Şikayet nedenlerinin görünen adları (REPORT_REASONS sırasıyla); veritabanına Türkçe değer yazılır. */
const reasonLabels = () => [
  t("reportSheet.reasonSpam"),
  t("reportSheet.reasonHarassment"),
  t("reportSheet.reasonInappropriate"),
  t("reportSheet.reasonSpoiler"),
  t("reportSheet.reasonOther"),
];

/**
 * Şikayet penceresi. Sistem uyarısı (Alert) üstüne açılan ikinci bir sistem penceresi iOS'ta
 * dokunulamaz kalabildiği ve Android'de en fazla 3 seçenek gösterebildiği için kendi penceremiz.
 */
export function ReportSheet({
  visible,
  onClose,
  targetType,
  targetId,
  title,
  note,
  onSent,
  person,
  onBlocked,
}: {
  visible: boolean;
  onClose: () => void;
  targetType: ReportTarget;
  targetId: string;
  title: string;
  /** Nedenlerin üstünde kısa açıklama (ör. neyin inceleneceği). */
  note?: string;
  onSent?: (targetId: string) => void;
  /** Verilirse şikâyetten sonra bu kişiyi engellemek isteyip istemediği sorulur. */
  person?: { id: string; name: string };
  onBlocked?: () => void;
}) {
  const { session } = useAuth();
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setReason(null);
    setDetails("");
    setSent(false);
    setError(null);
    onClose();
  }

  async function send() {
    if (!reason) {
      setError(t("reportSheet.pickReason"));
      return;
    }
    if (!session) return;
    setSending(true);
    setError(null);
    try {
      await report(session.user.id, targetType, targetId, details.trim() ? `${reason}: ${details.trim()}` : reason);
      setSent(true);
      onSent?.(targetId);
    } catch {
      setError(t("communityLib.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  async function block() {
    if (!session || !person) return;
    setSending(true);
    setError(null);
    try {
      await blockUser(session.user.id, person.id);
      markBlocked(person.id);
      close();
      onBlocked?.();
    } catch {
      setError(t("chatReport.blockFailed"));
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessible={false} onAccessibilityEscape={close}>
        {/* İçeriğe dokunmak pencereyi kapatmasın. */}
        <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
          {sent ? (
            <>
              <Text style={styles.title}>{t("reportSheet.thanks")}</Text>
              <Text style={styles.muted}>{t("reportSheet.received")}</Text>
              {person ? (
                <>
                  <Text style={styles.ask}>{t("chatReport.askBlock", { name: person.name })}</Text>
                  <Text style={styles.muted}>{t("chatReport.blockBody")}</Text>
                  <ErrorText>{error}</ErrorText>
                  <View style={styles.actions}>
                    <View style={styles.flex}>
                      <Button variant="ghost" title={t("chatReport.notNow")} onPress={close} />
                    </View>
                    <View style={styles.flex}>
                      <Button title={t("userScreen.block")} onPress={block} loading={sending} />
                    </View>
                  </View>
                </>
              ) : (
                <Button title={t("common.close")} onPress={close} />
              )}
            </>
          ) : (
            <>
              <Text style={styles.title}>{title}</Text>
              {note ? <Text style={styles.muted}>{note}</Text> : null}
              <Text style={styles.muted}>{t("reportSheet.why")}</Text>
              {REPORT_REASONS.map((r, i) => (
                <Pressable
                  key={r}
                  onPress={() => setReason(r)}
                  style={[styles.reason, reason === r && styles.reasonOn]}
                >
                  <Text style={[styles.reasonText, reason === r && styles.reasonTextOn]}>{reasonLabels()[i] ?? r}</Text>
                </Pressable>
              ))}
              <TextInput
                style={styles.input}
                placeholder={t("reportSheet.details")}
                placeholderTextColor={colors.textMuted}
                value={details}
                onChangeText={setDetails}
                maxLength={400}
                multiline
              />
              <ErrorText>{error}</ErrorText>
              <View style={styles.actions}>
                <View style={styles.flex}>
                  <Button variant="ghost" title={t("common.cancel")} onPress={close} />
                </View>
                <View style={styles.flex}>
                  <Button title={t("common.send")} onPress={send} loading={sending} />
                </View>
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 20 },
  sheet: { backgroundColor: colors.surface, borderRadius: 16, padding: 18, gap: 10 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  muted: { color: colors.textMuted, fontSize: 14 },
  ask: { color: colors.text, fontSize: 16, fontWeight: "700", marginTop: 4 },
  reason: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 11 },
  reasonOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  reasonText: { color: colors.textSoft, fontSize: 15, fontWeight: "600" },
  reasonTextOn: { color: colors.text },
  input: {
    minHeight: 60,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.text,
    fontSize: 14,
    padding: 10,
    textAlignVertical: "top",
  },
  actions: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
});
