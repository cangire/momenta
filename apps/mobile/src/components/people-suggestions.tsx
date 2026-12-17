import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { follow, type PersonSuggestion, suggestPeople, unfollow } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

type FollowState = "none" | "following" | "requested";

/**
 * Tanıyabileceğin kişiler: yeni kullanıcının boş "Takip ettiklerin" akışında. Ortak içeriği olanlar önce; henüz
 * kütüphanesi boşsa en etkin hesaplar. Takip edince satır yerinde kalır ("Takip ediliyor ✓", geri alınabilir) ve
 * akış yenilenir.
 */
export function PeopleSuggestions({ onFollowed }: { onFollowed?: () => void }) {
  const { session } = useAuth();
  const myId = session?.user.id ?? null;
  const [people, setPeople] = useState<PersonSuggestion[] | null>(null);
  const [states, setStates] = useState<Record<string, FollowState>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    suggestPeople(8)
      .then((p) => !cancelled && setPeople(p))
      .catch((e) => {
        logError(e, "peopleSuggestions.load");
        if (!cancelled) setPeople([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(p: PersonSuggestion) {
    if (!myId || busy) return;
    const current = states[p.id] ?? "none";
    setBusy(p.id);
    try {
      if (current === "none") {
        const next = await follow(myId, p.id);
        setStates((s) => ({ ...s, [p.id]: next }));
        onFollowed?.();
      } else {
        await unfollow(myId, p.id);
        setStates((s) => ({ ...s, [p.id]: "none" }));
        onFollowed?.();
      }
    } catch (e) {
      logError(e, "peopleSuggestions.follow");
    } finally {
      setBusy(null);
    }
  }

  if (people === null) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  if (people.length === 0) return null;

  return (
    <View style={styles.container} testID="people-suggestions">
      <Text style={styles.title}>{t("feed.suggestTitle")}</Text>
      <Text style={styles.sub}>{t("feed.suggestSub")}</Text>
      {people.map((p) => {
        const state = states[p.id] ?? "none";
        return (
          <UserRow
            key={p.id}
            user={p}
            note={p.common > 0 ? t("feed.suggestCommon", { count: p.common }) : undefined}
            right={
              <Pressable
                onPress={() => toggle(p)}
                disabled={busy === p.id}
                accessibilityRole="button"
                style={[styles.button, state === "none" ? styles.buttonOn : styles.buttonOff]}
              >
                {busy === p.id ? (
                  <ActivityIndicator size="small" color={colors.text} />
                ) : (
                  <Text style={styles.buttonText}>
                    {state === "none"
                      ? t("userScreen.follow")
                      : state === "requested"
                        ? t("userScreen.requested")
                        : t("userScreen.followingBtn")}
                  </Text>
                )}
              </Pressable>
            }
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignSelf: "stretch", marginTop: 8 },
  spinner: { marginTop: 16 },
  title: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 2, marginBottom: 6 },
  button: { minWidth: 104, alignItems: "center", paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  buttonOn: { backgroundColor: colors.accentFill },
  buttonOff: { backgroundColor: colors.surface },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "800" },
});
