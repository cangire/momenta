import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { getSteamLink, linkSteam, STEAM_PRIVACY_URL, syncSteam, unlinkSteam, type SteamLink } from "@/lib/steam";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

const linkMessages = (): Record<string, string> => ({
  cancelled: t("steamCard.link.cancelled"),
  taken: t("steamCard.link.taken"),
  expired: t("steamCard.link.expired"),
  error: t("steamCard.link.error"),
});

/** Kütüphane ekranındaki Steam kartı: bağla, senkronize et, bağlantıyı kaldır. */
export function SteamCard({ onSynced }: { onSynced: () => void }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [link, setLink] = useState<SteamLink | null | undefined>(undefined);
  const [busy, setBusy] = useState<"link" | "sync" | null>(null);
  const [message, setMessage] = useState<{ text: string; privacy?: boolean } | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setLink(await getSteamLink(userId));
    } catch {
      setLink(null);
    }
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (userId)
      getSteamLink(userId)
        .then((l) => !cancelled && setLink(l))
        .catch(() => !cancelled && setLink(null));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function sync() {
    setBusy("sync");
    setMessage(null);
    const result = await syncSteam();
    setBusy(null);
    if (result.ok) {
      const parts = [
        result.imported > 0
          ? t("steamCard.imported", { count: result.imported })
          : t("steamCard.upToDate", { count: result.total }),
        result.wishlisted > 0 ? t("steamCard.wishlisted", { count: result.wishlisted }) : null,
      ].filter(Boolean);
      setMessage({ text: `${parts.join(", ")}.` });
      onSynced();
    } else if (result.reason === "private") {
      setMessage({
        text: t("steamCard.private"),
        privacy: true,
      });
    } else {
      setMessage({ text: t("steamCard.syncFailed") });
    }
    await refresh();
  }

  async function connect() {
    setBusy("link");
    setMessage(null);
    const result = await linkSteam();
    setBusy(null);
    if (result === "ok") {
      await refresh();
      await sync(); // bağlanınca hemen içe aktar
    } else {
      setMessage({ text: linkMessages()[result] ?? linkMessages().error });
    }
  }

  function confirmUnlink() {
    Alert.alert(t("steamCard.unlinkTitle"), t("steamCard.unlinkBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("steamCard.unlink"),
        style: "destructive",
        onPress: async () => {
          if (!userId) return;
          await unlinkSteam(userId);
          await refresh();
        },
      },
    ]);
  }

  if (link === undefined) return null;

  return (
    <View style={styles.card}>
      {link ? (
        <View style={styles.row}>
          {link.avatarUrl ? <Image source={link.avatarUrl} style={styles.avatar} /> : null}
          <View style={styles.flex}>
            <Text style={styles.title}>Steam · {link.displayName ?? link.steamId}</Text>
            <Text style={styles.meta}>
              {link.itemCount !== null ? t("steamCard.games", { count: link.itemCount }) : t("steamCard.notSynced")}
              {link.lastSyncedAt ? ` · ${timeAgoTr(link.lastSyncedAt)}` : ""}
            </Text>
          </View>
          <Pressable onPress={sync} disabled={busy !== null} style={styles.button} hitSlop={6}>
            {busy === "sync" ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text style={styles.buttonText}>{t("steamCard.sync")}</Text>
            )}
          </Pressable>
        </View>
      ) : (
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.title}>{t("steamCard.addTitle")}</Text>
            <Text style={styles.meta}>{t("steamCard.addSub")}</Text>
          </View>
          <Pressable onPress={connect} disabled={busy !== null} style={styles.button} hitSlop={6}>
            {busy ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text style={styles.buttonText}>{t("steamCard.connect")}</Text>
            )}
          </Pressable>
        </View>
      )}

      {message ? (
        <Text style={styles.message}>
          {message.text}
          {message.privacy ? (
            <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(STEAM_PRIVACY_URL)}>
              {`  ${t("steamCard.openPrivacy")}`}
            </Text>
          ) : null}
        </Text>
      ) : null}

      {link ? (
        <Pressable onPress={confirmUnlink} hitSlop={6}>
          <Text style={styles.unlink}>{t("steamCard.removeLink")}</Text>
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
    backgroundColor: "#1B2838",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 70,
    alignItems: "center",
  },
  buttonText: { color: "#66C0F4", fontSize: 13, fontWeight: "700" },
  message: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
  link: { color: colors.accent, fontWeight: "700" },
  unlink: { color: colors.textMuted, fontSize: 12, textAlign: "right" },
});
