import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { accountsSupported, forgetAccount, getSavedAccounts, switchToAccount, type SavedAccount } from "@/lib/accounts";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

/**
 * Kayıtlı hesaplar: dokununca o hesaba geçilir (şifre sorulmaz). `currentUserId` verilirse o hesap işaretli ve
 * "Hesap ekle" düğmesi görünür (profil); verilmezse giriş ekranındaki "kaldığın yerden devam et" listesi.
 */
export function AccountSwitcher({ currentUserId, onDone }: { currentUserId?: string; onDone?: () => void }) {
  const [accounts, setAccounts] = useState<SavedAccount[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { session, setAddingAccount } = useAuth();
  const activeId = session?.user.id;

  useEffect(() => {
    let cancelled = false;
    getSavedAccounts().then((a) => !cancelled && setAccounts(a));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!accountsSupported) return null;
  if (accounts === null) return <ActivityIndicator color={colors.accent} />;
  const others = accounts.filter((a) => a.userId !== currentUserId);
  if (!currentUserId && others.length === 0) return null;

  async function choose(a: SavedAccount) {
    if (a.userId === currentUserId) return;
    // Hesap eklerken açık olan hesabı seçmek = vazgeç, o hesaba dön.
    if (a.userId === activeId) {
      setAddingAccount(false);
      onDone?.();
      return;
    }
    setBusy(a.userId);
    const ok = await switchToAccount(a);
    setBusy(null);
    if (!ok) {
      setAccounts((prev) => (prev ?? []).filter((x) => x.userId !== a.userId));
      Alert.alert(t("accountSwitcher.expired"), t("accountSwitcher.expiredBody", { username: a.username }));
      return;
    }
    onDone?.();
    router.replace("/");
  }

  function remove(a: SavedAccount) {
    Alert.alert(t("accountSwitcher.removeTitle"), t("accountSwitcher.removeBody", { username: a.username }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("accountSwitcher.remove"),
        style: "destructive",
        onPress: async () => {
          await forgetAccount(a.userId);
          setAccounts((prev) => (prev ?? []).filter((x) => x.userId !== a.userId));
        },
      },
    ]);
  }

  async function addAccount() {
    onDone?.();
    const { unregisterPush } = await import("@/lib/push");
    await unregisterPush().catch(() => {});
    setAddingAccount(true);
  }

  const list = currentUserId ? accounts : others;
  return (
    <View style={styles.list}>
      {!currentUserId ? <Text style={styles.title}>{t("accountSwitcher.saved")}</Text> : null}
      {list.map((a) => {
        const current = a.userId === currentUserId;
        return (
          <Pressable
            key={a.userId}
            onPress={() => choose(a)}
            onLongPress={() => !current && remove(a)}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
          >
            <PersonAvatar name={a.displayName ?? a.username} photoUrl={a.avatarUrl} size={40} />
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>
                {a.displayName ?? a.username}
              </Text>
              <Text style={styles.username}>@{a.username}</Text>
            </View>
            {busy === a.userId ? (
              <ActivityIndicator color={colors.accent} />
            ) : current ? (
              <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            )}
          </Pressable>
        );
      })}
      {currentUserId ? (
        <>
          <Pressable onPress={addAccount} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
            <View style={styles.addIcon}>
              <Ionicons name="add" size={22} color={colors.accent} />
            </View>
            <Text style={styles.name}>{t("accountSwitcher.add")}</Text>
          </Pressable>
          <Text style={styles.hint}>{t("accountSwitcher.hint")}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  title: { color: colors.textMuted, fontSize: 13, fontWeight: "700", marginBottom: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    marginBottom: 6,
  },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  username: { color: colors.textMuted, fontSize: 13 },
  addIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  hint: { color: colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 4 },
});
