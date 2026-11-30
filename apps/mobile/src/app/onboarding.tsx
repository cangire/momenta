import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import {
  backupSize,
  pickBackup,
  restoreBackup,
  type MomentaBackup,
} from "@/lib/data-export";
import { acceptInvite, pendingInviter } from "@/lib/invite";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export default function OnboardingScreen() {
  const { session, refreshProfile, signOut } = useAuth();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [inviter, setInviter] = useState("");
  // Hızlı kurulum: önceki hesabın "Verilerimi indir" dosyası. Ad önceden dolar; profil oluşunca veriler yüklenir.
  const [backup, setBackup] = useState<MomentaBackup | null>(null);

  async function chooseBackup() {
    setError(null);
    try {
      const b = await pickBackup();
      if (!b) return;
      setBackup(b);
      if (!username && b.profile?.username) setUsername(b.profile.username);
      if (!displayName && b.profile?.display_name)
        setDisplayName(b.profile.display_name);
    } catch {
      setError(t("restore.badFile"));
    }
  }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Anlık denetim: biçim, ayrılmış adlar, alınmış mı.
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  const debounced = useDebounced(clean, 350);
  const [status, setStatus] = useState<{ name: string; value: string } | null>(
    null,
  );

  // Davet bağlantısıyla gelindiyse davet eden önceden dolu.
  useEffect(() => {
    pendingInviter().then((u) => u && setInviter((cur) => cur || u));
  }, []);

  useEffect(() => {
    if (debounced.length < 3) return;
    let cancelled = false;
    supabase
      .rpc("username_status", { p: debounced })
      .then(
        ({ data }) =>
          !cancelled &&
          setStatus({ name: debounced, value: String(data ?? "") }),
      );
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const current = status?.name === clean ? status.value : null;
  const hint =
    clean.length === 0
      ? null
      : !USERNAME_RE.test(clean)
        ? { ok: false, text: t("onboarding.hintFormat") }
        : current === "taken"
          ? { ok: false, text: t("onboarding.hintTaken") }
          : current === "reserved"
            ? { ok: false, text: t("onboarding.hintReserved") }
            : current === "ok"
              ? { ok: true, text: t("onboarding.hintOk") }
              : null;

  async function save() {
    if (current === "taken" || current === "reserved") {
      setError(
        current === "taken"
          ? t("onboarding.errTaken")
          : t("onboarding.errReserved"),
      );
      return;
    }
    if (!USERNAME_RE.test(clean)) {
      setError(t("onboarding.errFormat"));
      return;
    }
    if (!session) return;
    setLoading(true);
    setError(null);
    const { error } = await supabase.from("profiles").insert({
      id: session.user.id,
      username: clean,
      display_name: displayName.trim() || null,
    });
    setLoading(false);
    if (error) {
      // 23505 = unique ihlali (kullanıcı adı alınmış)
      setError(
        error.code === "23505"
          ? t("onboarding.errTaken")
          : error.code === "23514"
            ? t("onboarding.errReserved")
            : error.message,
      );
      return;
    }
    if (backup) await restoreBackup(backup).catch(() => null);
    const by = inviter.trim().replace(/^@/, "");
    if (by) await acceptInvite(by).catch(() => null);
    await refreshProfile();
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>{t("onboarding.title")}</Text>
      <Text style={styles.subtitle}>{t("onboarding.subtitle")}</Text>
      <View style={styles.form}>
        <TextField
          placeholder={t("onboarding.usernamePlaceholder")}
          value={username}
          onChangeText={setUsername}
          maxLength={25}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {hint ? (
          <Text style={[styles.hint, hint.ok && styles.hintOk]}>
            {hint.text}
          </Text>
        ) : null}
        <TextField
          placeholder={t("onboarding.displayNamePlaceholder")}
          autoCapitalize="words"
          value={displayName}
          onChangeText={setDisplayName}
        />
        <TextField
          placeholder={t("onboarding.inviterPlaceholder")}
          value={inviter}
          onChangeText={setInviter}
          maxLength={25}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {backup ? (
          <Text style={styles.backupNote}>
            {t("restore.selected", backupSize(backup))}
          </Text>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button title={t("common.continue")} onPress={save} loading={loading} />
        <Button
          variant="ghost"
          title={backup ? t("restore.change") : t("restore.fromBackup")}
          onPress={chooseBackup}
        />
        <Button
          variant="ghost"
          title={t("settings.signOut")}
          onPress={signOut}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: 24,
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  form: { gap: 12, marginTop: 32 },
  hint: { color: colors.danger, fontSize: 13, marginTop: -6, marginLeft: 4 },
  hintOk: { color: "#22C55E" },
  backupNote: { color: colors.textSoft, fontSize: 13, marginLeft: 4 },
});
