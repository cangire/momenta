import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { follow, type FollowState, unfollow } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

/** Listede takip: düğmenin durumu kişi başına tutulur, sunucu cevabı beklenmeden değişir, olmazsa geri döner. */
export function useFollowStates(onFollowed?: () => void) {
  const { session } = useAuth();
  const myId = session?.user.id ?? null;
  const [states, setStates] = useState<Record<string, FollowState>>({});
  // Cevabı beklenen kişiler: aynı kişiye ikinci basış yok sayılır; diğerleri aynı anda takip edilebilir.
  const pending = useRef(new Set<string>());

  async function toggle(id: string, current: FollowState) {
    if (!myId || current === "blocked" || pending.current.has(id)) return;
    const set = (v: FollowState) => setStates((s) => ({ ...s, [id]: v }));
    pending.current.add(id);
    set(current === "none" ? "following" : "none");
    try {
      if (current === "none") set(await follow(myId, id));
      else await unfollow(myId, id);
      onFollowed?.();
    } catch (e) {
      set(current);
      logError(e, "followButton.toggle");
    } finally {
      pending.current.delete(id);
    }
  }

  /** Liste sunucudan tazelendi: oradaki durum geçerli; cevabı beklenenler kalır. */
  const reset = useCallback(
    () => setStates((s) => Object.fromEntries(Object.entries(s).filter(([id]) => pending.current.has(id)))),
    [],
  );

  return { states, toggle, reset };
}

export function FollowButton({
  state,
  onPress,
  compact,
}: {
  state: FollowState;
  onPress: () => void;
  compact?: boolean;
}) {
  // Engeli kaldırmak profilinden: burada yanlışlıkla basılmasın.
  if (state === "blocked") return <Text style={styles.blocked}>{t("peopleSearch.blocked")}</Text>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.button, compact && styles.compact, state === "none" ? styles.on : styles.off]}
    >
      <Text style={styles.text}>
        {state === "none"
          ? t("userScreen.follow")
          : state === "requested"
            ? t("userScreen.requested")
            : t("userScreen.followingBtn")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  compact: { minWidth: 0, alignSelf: "stretch" },
  button: { minWidth: 104, alignItems: "center", paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  on: { backgroundColor: colors.accentFill },
  off: { backgroundColor: colors.surface },
  text: { color: colors.text, fontSize: 13, fontWeight: "800" },
  blocked: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
});
