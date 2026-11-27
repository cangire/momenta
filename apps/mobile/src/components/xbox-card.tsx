import { Image } from "expo-image";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { getXboxLink, linkXbox, syncXbox, unlinkXbox, type XboxLink } from "@/lib/xbox";
import { useAuth } from "@/providers/auth-provider";

const MESSAGES: Record<string, string> = {
  cancelled: "Xbox bağlama iptal edildi.",
  taken: "Bu Xbox hesabı başka bir Momenta hesabına bağlı.",
  error: "Xbox bağlanamadı, tekrar dene.",
  not_configured: "Xbox bağlantısı henüz hazır değil, yakında açılacak.",
};

/** Kütüphane ekranındaki Xbox kartı (OpenXBL üzerinden). */
export function XboxCard({ onSynced }: { onSynced: () => void }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [link, setLink] = useState<XboxLink | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (userId) setLink(await getXboxLink(userId).catch(() => null));
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (userId) getXboxLink(userId).then((l) => !cancelled && setLink(l)).catch(() => !cancelled && setLink(null));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function sync() {
    setBusy(true);
    setMessage(null);
    const r = await syncXbox();
    setBusy(false);
    setMessage(r ? `${r.imported > 0 ? `${r.imported} yeni oyun eklendi` : `${r.total} oyun güncel`}.` : "Xbox senkronizasyonu başarısız.");
    if (r) onSynced();
    await refresh();
  }

  async function connect() {
    setBusy(true);
    setMessage(null);
    const result = await linkXbox();
    setBusy(false);
    if (result === "ok") {
      await refresh();
      await sync();
    } else {
      setMessage(MESSAGES[result] ?? MESSAGES.error);
    }
  }

  function confirmUnlink() {
    Alert.alert("Xbox bağlantısını kaldır", "Kütüphanendeki oyunlar silinmez; yalnızca senkronizasyon durur.", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Kaldır",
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
          <Text style={styles.title}>{link ? `Xbox · ${link.gamertag}` : "Xbox oyunlarını ekle"}</Text>
          <Text style={styles.meta}>
            {link
              ? `${link.itemCount !== null ? `${link.itemCount} oyun` : "Henüz senkronize edilmedi"}${
                  link.lastSyncedAt ? ` · ${timeAgoTr(link.lastSyncedAt)}` : ""
                }`
              : "Microsoft hesabınla giriş yap; oynadığın oyunlar gelsin."}
          </Text>
        </View>
        <Pressable onPress={link ? sync : connect} disabled={busy} style={styles.button} hitSlop={6}>
          {busy ? (
            <ActivityIndicator color={colors.text} size="small" />
          ) : (
            <Text style={styles.buttonText}>{link ? "Senkronize et" : "Bağla"}</Text>
          )}
        </Pressable>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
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
    backgroundColor: "#107C10",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 70,
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  message: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
  unlink: { color: colors.textMuted, fontSize: 12, textAlign: "right" },
});
