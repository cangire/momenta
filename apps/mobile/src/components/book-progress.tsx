import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { getBookPages, MAX_PAGES, saveBookPages, type BookPages } from "@/lib/book-pages";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";

const digits = (v: string) => v.replace(/[^0-9]/g, "");
const num = (v: string) => (v ? Number.parseInt(v, 10) : 0);

/** Kitapta kalınan sayfa: "155 / 380". Toplam, baskıya göre düzeltilebilir. Bitmiş ya da bırakılmış kitapta görünmez. */
export function BookProgress({
  mediaId,
  pages,
  syncKey = 0,
  onChange,
}: {
  mediaId: string;
  /** Katalogdaki sayfa sayısı (baskıların ortancası). */
  pages: number | null | undefined;
  syncKey?: number;
  onChange?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [state, setState] = useState<BookPages | null>(null);
  // Yazılan ama kaydedilmemiş değerler; null: kayıttaki.
  const [page, setPage] = useState<string | null>(null);
  const [total, setTotal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getBookPages(userId, mediaId).then((s) => !cancelled && setState(s));
    return () => {
      cancelled = true;
    };
  }, [userId, mediaId, syncKey]);

  if (!userId || !state || state.status === "completed" || state.status === "dropped") return null;

  const savedTotal = state.total ?? pages ?? null;
  const pageText = page ?? (state.page ? String(state.page) : "");
  const totalText = total ?? (savedTotal ? String(savedTotal) : "");
  const dirty = num(pageText) !== state.page || num(totalText) !== (savedTotal ?? 0);
  const percent = savedTotal && state.page ? Math.min(100, Math.round((state.page / savedTotal) * 100)) : null;

  async function save() {
    const next = { page: num(pageText), total: num(totalText) || null };
    if (next.page > MAX_PAGES || (next.total ?? 0) > MAX_PAGES) return setError(t("bookProgress.tooMany"));
    if (next.total && next.page > next.total) return setError(t("bookProgress.overTotal", { total: next.total }));
    tap();
    setSaving(true);
    setError(null);
    try {
      const status = await saveBookPages(userId!, mediaId, state!, next);
      setState({ status, ...next });
      setPage(null);
      setTotal(null);
      onChange?.();
    } catch {
      setError(t("episodeProgress.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.card} testID="book-progress">
      <View style={styles.head}>
        <Ionicons name="book-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{t("episodeProgress.readTitle")}</Text>
        {percent !== null ? <Text style={styles.percent}>{t("episodeProgress.percent", { percent })}</Text> : null}
      </View>
      <View style={styles.row}>
        <TextInput
          value={pageText}
          onChangeText={(v) => setPage(digits(v))}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={t("bookProgress.page")}
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={() => dirty && save()}
          selectTextOnFocus
          maxLength={4}
          style={styles.input}
        />
        <Text style={styles.of}>/</Text>
        <TextInput
          value={totalText}
          onChangeText={(v) => setTotal(digits(v))}
          placeholder="?"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={t("bookProgress.total")}
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={() => dirty && save()}
          selectTextOnFocus
          maxLength={4}
          style={[styles.input, styles.total]}
        />
        <Text style={styles.of}>{t("bookProgress.unit")}</Text>
        <Pressable
          onPress={save}
          disabled={!dirty || saving}
          accessibilityRole="button"
          style={[styles.save, (!dirty || saving) && styles.off]}
        >
          {saving ? (
            <ActivityIndicator color={colors.text} size="small" />
          ) : (
            <Text style={styles.saveText}>{t("common.save")}</Text>
          )}
        </Pressable>
      </View>
      <Text style={styles.hint}>{t("bookProgress.hint")}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
    gap: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "800" },
  percent: { color: colors.accent, fontSize: 14, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    minWidth: 58,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  total: { color: colors.textSoft, fontWeight: "600" },
  of: { color: colors.textMuted, fontSize: 14 },
  save: {
    marginLeft: "auto",
    minWidth: 84,
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: colors.accentFill,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  off: { opacity: 0.4 },
  saveText: { color: colors.text, fontSize: 14, fontWeight: "800" },
  hint: { color: colors.textMuted, fontSize: 12 },
  error: { color: colors.danger, fontSize: 12 },
});
