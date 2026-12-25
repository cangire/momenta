import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Alert, Linking, StyleSheet, Text, View } from "react-native";

import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { showError } from "@/lib/report-error";
import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import {
  deleteCreationUpdate,
  getCreationUpdates,
  linkLabel,
  postCreationUpdate,
  type CreationUpdate,
} from "@/lib/community";
import { t } from "@/lib/i18n";
import { timeAgoTr } from "@/lib/reviews";

/**
 * Eser güncellemeleri: üretici kısa duyurular paylaşır ("yeni bölüm çıktı", "fragman geldi"); eseri kütüphanesine
 * ekleyenlere ve beğenenlere bildirim gider. Başkaları için yalnızca liste (hiç yoksa görünmez).
 */
export function CreationUpdates({ creationId, mine }: { creationId: string; mine: boolean }) {
  const [items, setItems] = useState<CreationUpdate[] | null>(null);
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    getCreationUpdates(creationId)
      .then((u) => {
        if (!active) return;
        setItems(u);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [creationId, version]);

  async function post() {
    setSaving(true);
    setError(null);
    try {
      const notified = await postCreationUpdate(creationId, body, link.trim());
      setWriting(false);
      setBody("");
      setLink("");
      setVersion((v) => v + 1);
      Alert.alert(
        t("creationUpdates.shared"),
        notified ? t("creationUpdates.notified", { count: notified }) : t("creationUpdates.notifyLater"),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t("creationUpdates.shareFailed"));
    } finally {
      setSaving(false);
    }
  }

  function remove(u: CreationUpdate) {
    Alert.alert(t("creationUpdates.deleteTitle"), t("creationUpdates.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          await deleteCreationUpdate(u.id).catch((e) => showError(e, "creationUpdates.delete"));
          setVersion((v) => v + 1);
        },
      },
    ]);
  }

  // Yalnızca sahibine: ziyaretçi için gelişme olup olmadığı bilinmiyor, boş kutu göstermeyelim.
  if (items === null && failed && mine)
    return (
      <LoadError
        onRetry={() => {
          setFailed(false);
          setVersion((v) => v + 1);
        }}
      />
    );
  if (items === null || (!mine && items.length === 0)) return null;

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="newspaper-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{t("creationUpdates.title")}</Text>
        <View style={styles.flex} />
        {mine && !writing ? (
          <Pressable onPress={() => setWriting(true)} hitSlop={8}>
            <Text style={styles.add}>{t("creationUpdates.add")}</Text>
          </Pressable>
        ) : null}
      </View>

      {writing ? (
        <View style={styles.form}>
          <TextField
            placeholder={t("creationUpdates.bodyPlaceholder")}
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={500}
          />
          <TextField
            placeholder={t("creationUpdates.linkPlaceholder")}
            value={link}
            onChangeText={setLink}
            autoCapitalize="none"
            keyboardType="url"
            maxLength={500}
          />
          <Text style={styles.muted}>{t("creationUpdates.notifyHint")}</Text>
          <ErrorText>{error}</ErrorText>
          <Button title={t("common.share")} onPress={post} loading={saving} />
          <Pressable onPress={() => setWriting(false)} hitSlop={8}>
            <Text style={styles.cancel}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
      ) : null}

      {items.length === 0 && !writing ? <Text style={styles.muted}>{t("creationUpdates.emptyHint")}</Text> : null}

      {items.map((u) => (
        <View key={u.id} style={styles.item}>
          <View style={styles.itemHead}>
            <Text style={styles.time}>{timeAgoTr(u.createdAt)}</Text>
            {mine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.delete")}
                onPress={() => remove(u)}
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={15} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.body}>{u.body}</Text>
          {u.linkUrl ? (
            <Pressable onPress={() => Linking.openURL(u.linkUrl!)} style={styles.link} hitSlop={6}>
              <Ionicons name="open-outline" size={14} color={colors.accent} />
              <Text style={styles.linkText}>{linkLabel(u.linkUrl)}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: colors.text, fontSize: 17, fontWeight: "800" },
  flex: { flex: 1 },
  add: { color: colors.accent, fontSize: 14, fontWeight: "800" },
  form: { gap: 8 },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  cancel: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  item: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  itemHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  time: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  link: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  linkText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
});
