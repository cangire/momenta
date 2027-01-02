import { Image } from "expo-image";
import { useCallback, useEffect, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";

import { TextField } from "@/components/form";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { connectXboxWithKey, getXboxLink, OPENXBL_SITE, syncXbox, unlinkXbox, type XboxLink } from "@/lib/xbox";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

const messages = (): Record<string, string> => ({
  invalid_format: t("xboxCard.msg.invalid_format"),
  invalid_key: t("xboxCard.msg.invalid_key"),
  taken: t("xboxCard.msg.taken"),
  error: t("xboxCard.msg.error"),
});

/** Kütüphane ekranındaki Xbox kartı (OpenXBL üzerinden). */
export function XboxCard({ onSynced }: { onSynced: () => void }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [link, setLink] = useState<XboxLink | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [key, setKey] = useState("");

  const refresh = useCallback(async () => {
    if (userId) setLink(await getXboxLink(userId).catch(() => null));
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (userId)
      getXboxLink(userId)
        .then((l) => !cancelled && setLink(l))
        .catch(() => !cancelled && setLink(null));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function sync() {
    setBusy(true);
    setMessage(null);
    const r = await syncXbox();
    setBusy(false);
    setMessage(
      r
        ? t("xboxCard.syncResult", {
            result:
              r.imported > 0
                ? t("xboxCard.imported", { count: r.imported })
                : t("xboxCard.upToDate", { count: r.total }),
          })
        : t("xboxCard.syncFailed"),
    );
    if (r) onSynced();
    await refresh();
  }

  // Microsoft girişi (OpenXBL uygulaması) Türkiye'den engellendiği için şimdilik kişisel anahtarla bağlanıyor.
  async function connectWithKey() {
    setBusy(true);
    setMessage(null);
    const result = await connectXboxWithKey(key);
    setBusy(false);
    if (result.ok) {
      setKey("");
      setKeyOpen(false);
      await refresh();
      await sync();
    } else {
      setMessage(messages()[result.reason] ?? messages().error);
    }
  }

  function confirmUnlink() {
    Alert.alert(t("xboxCard.unlinkTitle"), t("xboxCard.unlinkBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("xboxCard.unlink"),
        style: "destructive",
        onPress: async () => {
          await unlinkXbox();
          await refresh();
        },
      },
    ]);
  }

  if (link === undefined) return null;

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        {link?.avatarUrl ? <Image source={link.avatarUrl} style={styles.avatar} /> : null}
        <View style={styles.flex}>
          <Text style={styles.title}>{link ? `Xbox · ${link.gamertag}` : t("xboxCard.addTitle")}</Text>
          <Text style={styles.meta}>
            {link
              ? `${link.itemCount !== null ? t("xboxCard.games", { count: link.itemCount }) : t("xboxCard.notSynced")}${
                  link.lastSyncedAt ? ` · ${timeAgoTr(link.lastSyncedAt)}` : ""
                }`
              : t("xboxCard.addSub")}
          </Text>
        </View>
        <Pressable
          onPress={link ? sync : () => setKeyOpen((v) => !v)}
          disabled={busy}
          style={styles.button}
          hitSlop={6}
        >
          {busy ? (
            <ActivityIndicator color={colors.text} size="small" />
          ) : (
            <Text style={styles.buttonText}>{link ? t("xboxCard.sync") : t("xboxCard.connect")}</Text>
          )}
        </Pressable>
      </View>
      {!link && keyOpen ? (
        <View style={styles.keyBlock}>
          <Text style={styles.message}>
            {t("xboxCard.stepsBefore")}
            <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(OPENXBL_SITE)}>
              xbl.io
            </Text>
            {t("xboxCard.stepsAfter")}
          </Text>
          <TextField
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            value={key}
            onChangeText={setKey}
            style={styles.keyInput}
          />
          <Pressable onPress={connectWithKey} disabled={busy || !key.trim()} style={[styles.button, styles.keyButton]}>
            {busy ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text style={styles.buttonText}>{t("xboxCard.connect")}</Text>
            )}
          </Pressable>
          <Text style={styles.note}>{t("xboxCard.keyNote")}</Text>
        </View>
      ) : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {link ? (
        <Pressable onPress={confirmUnlink} hitSlop={6}>
          <Text style={styles.unlink}>{t("xboxCard.removeLink")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginTop: 8, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  avatar: { width: 36, height: 36, borderRadius: 6 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  button: {
    backgroundColor: "#107C10",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 70,
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  message: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
  keyBlock: { gap: 8 },
  keyInput: { paddingVertical: 10, fontSize: 14 },
  keyButton: { alignSelf: "flex-end" },
  link: { color: colors.accent, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 12 },
  unlink: { color: colors.textMuted, fontSize: 12, textAlign: "right" },
});
