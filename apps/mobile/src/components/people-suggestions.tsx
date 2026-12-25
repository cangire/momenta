import { useEffect, useRef, useState } from "react";
import { Link, router } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";

import { Pressable } from "@/components/pressable";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { genreLabel } from "@/lib/genres";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { logError } from "@/lib/report-error";
import { follow, type PersonSuggestion, suggestPeople, type SuggestionReason, unfollow } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

type FollowState = "none" | "following" | "requested";

/** "İkiniz de oynuyorsunuz: GTA VI", "Ortak: Dexter", "İkiniz de dinliyorsunuz: BLOK3", "Aynı tür · Film: Korku" */
export function reasonText(r: SuggestionReason | null): string | null {
  if (!r) return null;
  if (r.kind === "artist") return t("feed.suggestBothListen", { value: r.value });
  if (r.kind === "genre") {
    return t("feed.suggestSameGenre", { type: mediaTypeLabels()[r.type] ?? r.type, value: genreLabel(r.value) });
  }
  if (!r.now) return t("feed.suggestShared", { value: r.value });
  if (r.type === "game") return t("feed.suggestBothPlay", { value: r.value });
  if (r.type === "music") return t("feed.suggestBothListen", { value: r.value });
  if (r.type === "movie" || r.type === "tv" || r.type === "anime")
    return t("feed.suggestBothWatch", { value: r.value });
  return t("feed.suggestBothRead", { value: r.value });
}

/**
 * Tanıyabileceğin kişiler: yeni kullanıcının boş "Takip ettiklerin" akışında. Ortak içeriği olanlar önce; henüz
 * kütüphanesi boşsa en etkin hesaplar. Takip edince satır yerinde kalır ("Takip ediliyor ✓", geri alınabilir) ve
 * akış yenilenir.
 */
/** Öneri listesi ve takip düğmesi durumu (alt alta liste ve akıştaki yatay şerit ortak). */
function useSuggestions(limit: number, onFollowed?: () => void) {
  const { session } = useAuth();
  const myId = session?.user.id ?? null;
  const [people, setPeople] = useState<PersonSuggestion[] | null>(null);
  const [states, setStates] = useState<Record<string, FollowState>>({});
  // Sunucu cevabı beklenen kişiler: düğme beklemeden değişir (iyimser), aynı kişiye ikinci basış cevap gelene kadar
  // yok sayılır; diğer kişiler aynı anda takip edilebilir.
  const pending = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    suggestPeople(limit)
      .then((p) => !cancelled && setPeople(p))
      .catch((e) => {
        logError(e, "peopleSuggestions.load");
        if (!cancelled) setPeople([]);
      });
    return () => {
      cancelled = true;
    };
  }, [limit]);

  async function toggle(p: PersonSuggestion) {
    if (!myId || pending.current.has(p.id)) return;
    const current = states[p.id] ?? "none";
    const set = (v: FollowState) => setStates((s) => ({ ...s, [p.id]: v }));
    pending.current.add(p.id);
    set(current === "none" ? "following" : "none");
    try {
      if (current === "none") set(await follow(myId, p.id));
      else await unfollow(myId, p.id);
      onFollowed?.();
    } catch (e) {
      set(current);
      logError(e, "peopleSuggestions.follow");
    } finally {
      pending.current.delete(p.id);
    }
  }

  return { people, states, toggle };
}

function FollowButton({ state, onPress, compact }: { state: FollowState; onPress: () => void; compact?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.button, compact && styles.buttonCompact, state === "none" ? styles.buttonOn : styles.buttonOff]}
    >
      <Text style={styles.buttonText}>
        {state === "none"
          ? t("userScreen.follow")
          : state === "requested"
            ? t("userScreen.requested")
            : t("userScreen.followingBtn")}
      </Text>
    </Pressable>
  );
}

export function PeopleSuggestions({
  onFollowed,
  onCount,
}: {
  onFollowed?: () => void;
  /** Bu listeden takip edilen (ya da istek gönderilen) kişi sayısı. */
  onCount?: (n: number) => void;
}) {
  const { people, states, toggle } = useSuggestions(8, onFollowed);
  const count = Object.values(states).filter((s) => s !== "none").length;
  useEffect(() => onCount?.(count), [count, onCount]);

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
            detail={reasonText(p.reason)}
            right={<FollowButton state={state} onPress={() => toggle(p)} />}
          />
        );
      })}
    </View>
  );
}

/**
 * Akış doluyken, az kişiyi takip edene birkaç gönderiden sonra yatay "Tanıyabileceğin kişiler" şeridi. Takip edince
 * kart yerinde kalır (geri alınabilir); akış hemen yenilenmez, kaydırma yeri kaybolmasın. "Tümü" Arkadaşlarını bul'a gider.
 */
export function PeopleStrip() {
  const { people, states, toggle } = useSuggestions(10);
  if (!people || people.length === 0) return null;
  return (
    <View style={styles.strip} testID="people-strip">
      <View style={styles.stripHead}>
        <Text style={styles.title}>{t("feed.suggestTitle")}</Text>
        <Pressable onPress={() => router.push("/find-friends")} hitSlop={8}>
          <Text style={styles.all}>{t("feed.suggestAll")}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stripRow}>
        {people.map((p) => {
          const name = p.displayName ?? p.username;
          return (
            <View key={p.id} style={styles.card}>
              <Link href={{ pathname: "/user/[username]", params: { username: p.username } }} asChild>
                <Pressable style={styles.cardLink}>
                  <View style={styles.cardInner}>
                    <PersonAvatar name={name} photoUrl={p.avatarUrl} size={56} />
                    <Text style={styles.cardName} numberOfLines={1}>
                      {name}
                    </Text>
                    {/* Hep iki satırlık yer: düğmeler kartlar arasında aynı hizada kalsın. */}
                    <Text style={styles.cardNote} numberOfLines={2}>
                      {reasonText(p.reason) ??
                        (p.common > 0 ? t("feed.suggestCommon", { count: p.common }) : `@${p.username}`)}
                    </Text>
                  </View>
                </Pressable>
              </Link>
              <FollowButton state={states[p.id] ?? "none"} onPress={() => toggle(p)} compact />
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { paddingVertical: 14, gap: 10 },
  stripHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  stripRow: { gap: 10, paddingRight: 8 },
  card: {
    width: 136,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: "center",
    gap: 10,
  },
  cardLink: { alignSelf: "stretch" },
  cardInner: { alignItems: "center", gap: 4 },
  cardName: { color: colors.text, fontSize: 14, fontWeight: "700", maxWidth: 112 },
  cardNote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    minHeight: 32,
    maxWidth: 112,
    textAlign: "center",
  },
  buttonCompact: { minWidth: 0, alignSelf: "stretch" },
  container: { alignSelf: "stretch", marginTop: 8 },
  spinner: { marginTop: 16 },
  title: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 2, marginBottom: 6 },
  button: { minWidth: 104, alignItems: "center", paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  buttonOn: { backgroundColor: colors.accentFill },
  buttonOff: { backgroundColor: colors.surface },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "800" },
});
