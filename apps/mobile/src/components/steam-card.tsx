import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { getSteamLink, linkSteam, STEAM_PRIVACY_URL, syncSteam, unlinkSteam, type SteamLink } from "@/lib/steam";
import { useAuth } from "@/providers/auth-provider";

const LINK_MESSAGES: Record<string, string> = {
  cancelled: "Steam bağlama iptal edildi.",
  taken: "Bu Steam hesabı başka bir Momenta hesabına bağlı.",
  expired: "Bağlantı süresi doldu, tekrar dene.",
  error: "Steam bağlanamadı, tekrar dene.",
};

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
    if (userId) getSteamLink(userId).then((l) => !cancelled && setLink(l)).catch(() => !cancelled && setLink(null));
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
        result.imported > 0 ? `${result.imported} yeni oyun eklendi` : `${result.total} oyun güncel`,
        result.wishlisted > 0 ? `istek listende ${result.wishlisted} oyun` : null,
      ].filter(Boolean);
      setMessage({ text: `${parts.join(", ")}.` });
      onSynced();
    } else if (result.reason === "private") {
      setMessage({
        text: "Steam profilinde \"Oyun ayrıntıları\" gizli. Herkese açık yapıp tekrar dene.",
        privacy: true,
      });
    } else {
      setMessage({ text: "Senkronizasyon başarısız, tekrar dene." });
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
      setMessage({ text: LINK_MESSAGES[result] ?? LINK_MESSAGES.error });
    }
  }

  function confirmUnlink() {
    Alert.alert(
      "Steam bağlantısını kaldır",
      "Kütüphanendeki oyunlar silinmez; yalnızca otomatik senkronizasyon durur.",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Kaldır",
          style: "destructive",
          onPress: async () => {
            if (!userId) return;
            await unlinkSteam(userId);
            await refresh();
          },
        },
      ],
    );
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
              {link.itemCount !== null ? `${link.itemCount} oyun` : "Henüz senkronize edilmedi"}
              {link.lastSyncedAt ? ` · ${timeAgoTr(link.lastSyncedAt)}` : ""}
            </Text>
          </View>
          <Pressable onPress={sync} disabled={busy !== null} style={styles.button} hitSlop={6}>
            {busy === "sync" ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text style={styles.buttonText}>Senkronize et</Text>
            )}
          </Pressable>
        </View>
      ) : (
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.title}>Steam kütüphaneni ekle</Text>
            <Text style={styles.meta}>Oyunların ve oynama sürelerin otomatik gelsin.</Text>
          </View>
          <Pressable onPress={connect} disabled={busy !== null} style={styles.button} hitSlop={6}>
            {busy ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text style={styles.buttonText}>Bağla</Text>
            )}
          </Pressable>
        </View>
      )}

      {message ? (
        <Text style={styles.message}>
          {message.text}
          {message.privacy ? (
            <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(STEAM_PRIVACY_URL)}>
              {"  Gizlilik ayarlarını aç"}
            </Text>
          ) : null}
        </Text>
      ) : null}

      {link ? (
        <Pressable onPress={confirmUnlink} hitSlop={6}>
          <Text style={styles.unlink}>Bağlantıyı kaldır</Text>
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
