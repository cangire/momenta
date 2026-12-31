import { MEDIA_TYPES } from "@momenta/shared";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { logError, showError } from "@/lib/report-error";
import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import {
  backupSize,
  pickBackup,
  restoreBackup,
  type MomentaBackup,
} from "@/lib/data-export";
import {
  bandFromBirthYear,
  MIN_AGE,
  parseBirthYear,
  requestSystemAge,
  saveAgeBand,
  systemAgeAvailable,
} from "@/lib/age";
import { acceptInvite, pendingInviter } from "@/lib/invite";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export default function OnboardingScreen() {
  const { session, refreshProfile, signOut } = useAuth();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [inviter, setInviter] = useState("");
  // Yaş (13+): sistem sinyali olan cihazda (iOS 26+, Android) hesap açılınca Apple / Google'a sorulur; olmayanda
  // doğum yılı burada istenir (ayrı yaş ekranı yalnızca ikisi de sonuç vermezse açılır).
  const [askYear] = useState(() => !systemAgeAvailable());
  const [birthYear, setBirthYear] = useState("");
  // Hızlı kurulum: önceki hesabın "Verilerimi indir" dosyası. Ad önceden dolar; profil oluşunca veriler yüklenir.
  const [backup, setBackup] = useState<MomentaBackup | null>(null);
  // "Neyle ilgileniyorsun?": hepsi açık başlar; kapatılanlar arama, keşif ve önerilerde gelmez.
  // Sonradan Ayarlar → İlgilendiğim türler'den değiştirilebilir.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const toggleType = (type: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else if (next.size < MEDIA_TYPES.length - 1) next.add(type); // en az bir tür açık kalır
      return next;
    });

  async function chooseBackup() {
    setError(null);
    try {
      const b = await pickBackup();
      if (!b) return;
      setBackup(b);
      if (!username && b.profile?.username) setUsername(b.profile.username);
      if (!displayName && b.profile?.display_name)
        setDisplayName(b.profile.display_name);
      const prevHidden = (b.profile as { hidden_types?: string[] } | null)
        ?.hidden_types;
      if (prevHidden?.length) setHidden(new Set(prevHidden));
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
        (e: unknown) => logError(e, "onboarding.usernameStatus"),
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
    const year = askYear ? parseBirthYear(birthYear) : null;
    if (askYear && year === null) {
      setError(t("ageCheck.badYear"));
      return;
    }
    if (!session) return;
    setLoading(true);
    setError(null);
    const { error } = await supabase.from("profiles").insert({
      id: session.user.id,
      username: clean,
      display_name: displayName.trim() || null,
      hidden_types: [...hidden],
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
    // Yaş kaydı: başarısız olursa ya da sistem sinyali gelmezse yaş ekranı açılır (kapı _layout'ta).
    try {
      if (year !== null) await saveAgeBand(bandFromBirthYear(year), "self");
      else {
        const sys = await requestSystemAge();
        if (sys) await saveAgeBand(sys.band, sys.source);
      }
    } catch (e) {
      logError(e, "onboarding.age");
    }
    // Hesap oluştu; yedek / davet başarısız olsa da devam edilir ama kullanıcı bilgilendirilir.
    if (backup) {
      await restoreBackup(backup).catch((e) =>
        showError(e, "onboarding.restoreBackup", t("onboarding.restoreFailed")),
      );
    }
    const by = inviter.trim().replace(/^@/, "");
    if (by) {
      await acceptInvite(by).catch((e) =>
        showError(e, "onboarding.acceptInvite", t("onboarding.inviteFailed")),
      );
    }
    await refreshProfile();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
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
          {askYear ? (
            <>
              <TextField
                placeholder={t("onboarding.birthYearPlaceholder")}
                value={birthYear}
                onChangeText={(v) => setBirthYear(v.replace(/\D/g, "").slice(0, 4))}
                keyboardType="number-pad"
                maxLength={4}
                testID="onboarding-birth-year"
              />
              <Text style={styles.backupNote}>{t("onboarding.birthYearNote", { age: MIN_AGE })}</Text>
            </>
          ) : null}
          <Text style={styles.section}>{t("onboarding.interestsTitle")}</Text>
          <View style={styles.chips}>
            {MEDIA_TYPES.map((type) => {
              const on = !hidden.has(type);
              return (
                <Pressable
                  key={type}
                  onPress={() => toggleType(type)}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {mediaTypeLabels()[type]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.backupNote}>{t("onboarding.interestsHint")}</Text>
          {backup ? (
            <Text style={styles.backupNote}>
              {t("restore.selected", backupSize(backup))}
            </Text>
          ) : null}
          <ErrorText>{error}</ErrorText>
          <Button
            title={t("common.continue")}
            onPress={save}
            loading={loading}
          />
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, padding: 24, justifyContent: "center" },
  section: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 8,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: colors.text },
  title: { color: colors.text, fontSize: 28, fontFamily: fonts.display },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  form: { gap: 12, marginTop: 32 },
  hint: { color: colors.danger, fontSize: 13, marginTop: -6, marginLeft: 4 },
  hintOk: { color: colors.ok },
  backupNote: { color: colors.textSoft, fontSize: 13, marginLeft: 4 },
});
