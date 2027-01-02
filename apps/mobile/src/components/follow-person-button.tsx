import type { PersonDetail } from "@momenta/shared";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { ReactionButton } from "@/components/reaction-button";
import { colors } from "@/constants/colors";
import { isMusician } from "@/lib/concerts";
import { followPerson, getPersonFollow, unfollowPerson } from "@/lib/person-follows";
import { formatNumber, t } from "@/lib/i18n";

/** Kişi türüne göre "neyi haber veririz" metni. */
function promise(p: PersonDetail): string {
  if (isMusician(p.id)) return t("followPerson.promise.music");
  if (p.id.startsWith("igdb:")) return t("followPerson.promise.game");
  if (p.id.startsWith("ol:")) return t("followPerson.promise.book");
  if (p.id.startsWith("oa:")) return t("followPerson.promise.article");
  return t("followPerson.promise.video");
}

export function FollowPersonButton({ person }: { person: PersonDetail }) {
  const [state, setState] = useState<{ id: string; following: boolean; followers: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPersonFollow(person.id)
      .then((s) => !cancelled && setState({ id: person.id, ...s }))
      .catch(() => !cancelled && setState({ id: person.id, following: false, followers: 0 }));
    return () => {
      cancelled = true;
    };
  }, [person.id]);

  const current = state?.id === person.id ? state : null;

  async function toggle() {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      if (current.following) {
        await unfollowPerson(person.id);
        setState({ ...current, following: false, followers: Math.max(0, current.followers - 1) });
      } else {
        await followPerson(person);
        setState({ ...current, following: true, followers: current.followers + 1 });
      }
    } catch {
      setError(t("followPerson.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <ReactionButton
          effect="bell"
          active={!!current?.following}
          icon={current?.following ? "notifications" : "notifications-outline"}
          size={16}
          color={colors.text}
          onPress={toggle}
          disabled={!current || busy}
          style={[styles.button, current?.following && styles.buttonOn]}
          placeholder={!current || busy ? <ActivityIndicator size="small" color={colors.text} /> : null}
        >
          {current && !busy ? (
            <Text style={styles.buttonText}>
              {current.following ? t("followPerson.following") : t("followPerson.follow")}
            </Text>
          ) : null}
        </ReactionButton>
        {current && current.followers > 0 ? (
          <Text style={styles.count}>{t("followPerson.followers", { count: formatNumber(current.followers) })}</Text>
        ) : null}
      </View>
      <Text style={styles.hint}>{error ?? promise(person)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accentFill,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minWidth: 120,
    justifyContent: "center",
  },
  buttonOn: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  count: { color: colors.textMuted, fontSize: 13 },
  hint: { color: colors.textMuted, fontSize: 12 },
});
