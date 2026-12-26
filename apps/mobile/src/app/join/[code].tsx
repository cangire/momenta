import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { getGroupInvite, joinGroup, rememberGroupInvite, type GroupInvitePreview } from "@/lib/group-invite";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

const ERRORS = {
  invalid: "groupInvite.invalid",
  full: "groupInvite.full",
  tooMany: "groupInvite.tooMany",
  failed: "groupInvite.joinFailed",
} as const;

/**
 * Grup daveti (mymomenta.app/s/group/<kod> buraya gelir). Hesabı olan tek dokunuşla katılır; olmayan kaydolur, davet
 * saklanır ve hesabı hazır olunca ana sayfa bu ekranı yeniden açar.
 */
export default function JoinGroupScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session, profile } = useAuth();
  const ready = !!session && !!profile;
  // undefined: yükleniyor, null: geçersiz, "error": yüklenemedi.
  const [invite, setInvite] = useState<GroupInvitePreview | null | undefined | "error">(undefined);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      getGroupInvite(code).catch((e) => {
        logError(e, "join.load");
        return "error" as const;
      }),
    [code],
  );
  useEffect(() => {
    let cancelled = false;
    load().then((d) => !cancelled && setInvite(d));
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Yaş kapısı bu ekranı kapatıp yaş sorusuna gönderir: davet kaybolmasın, sonra ana sayfa yeniden açsın.
  const gated = ready && (profile.age_band === null || profile.age_band === "under13");
  useEffect(() => {
    if (gated) rememberGroupInvite(code);
  }, [gated, code]);

  async function join() {
    setJoining(true);
    setError(null);
    const r = await joinGroup(code);
    setJoining(false);
    if ("id" in r) router.replace({ pathname: "/group/[id]", params: { id: r.id } });
    else setError(t(ERRORS[r.error]));
  }

  async function signIn() {
    await rememberGroupInvite(code);
    router.replace(session ? "/onboarding" : "/sign-in");
  }

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ headerShown: false, title: "Momenta" }} />
      {invite === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={styles.content}>
          <Ionicons name="people-circle-outline" size={72} color={colors.accent} />
          {invite && invite !== "error" ? (
            <>
              <Text style={styles.title}>{t("groupInvite.invited", { name: invite.name })}</Text>
              <Text style={styles.muted}>{t("groupInvite.members", { count: invite.count })}</Text>
              <Text style={styles.body}>{t("groupInvite.pitch")}</Text>
              <View style={styles.actions}>
                <ErrorText>{error}</ErrorText>
                {ready ? (
                  <Button title={t("groupInvite.join")} onPress={join} loading={joining} />
                ) : (
                  <>
                    <Button title={t("groupInvite.signIn")} onPress={signIn} />
                    <Text style={styles.muted}>{t("groupInvite.signInHint")}</Text>
                  </>
                )}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.body}>
                {invite === "error" ? t("groupInvite.loadFailed") : t("groupInvite.invalid")}
              </Text>
              {invite === "error" ? (
                <View style={styles.actions}>
                  <Button
                    title={t("common.retry")}
                    onPress={() => {
                      setInvite(undefined);
                      load().then(setInvite);
                    }}
                  />
                </View>
              ) : null}
            </>
          )}
          <Button variant="ghost" title={t("groupInvite.home")} onPress={() => router.replace("/")} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: 24, gap: 10, alignItems: "center", maxWidth: 480, width: "100%", alignSelf: "center" },
  title: { color: colors.text, fontSize: 26, fontFamily: fonts.display, textAlign: "center" },
  body: { color: colors.textSoft, fontSize: 16, lineHeight: 23, textAlign: "center" },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  actions: { alignSelf: "stretch", gap: 10, marginTop: 14 },
});
