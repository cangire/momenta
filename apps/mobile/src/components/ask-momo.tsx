import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { momoState, useMomoHidden, type MomoMood } from "@/lib/momo";
import { useFinishedGear } from "@/lib/momo-gear";
import { MOMO_GESTURES } from "@/lib/momo-gesture";
import { t, type TKey } from "@/lib/i18n";
import { useOwnSeason, useOwnSeasonWaiting } from "@/lib/own-season";

const LINES: Record<MomoMood, TKey[]> = {
  idle: ["momo.idle1", "momo.idle2", "momo.idle3", "momo.idle4"],
  happy: ["momo.happy1", "momo.happy2", "momo.happy3"],
  sleep: ["momo.sleep1", "momo.sleep2"],
};
const CAT = 84;
/** Momo kutudan bu yana atlar, oradan kutuyu iter (lib/momo-nap.ts): kuyruğu sözün üstüne binmesin. */
const ROOM = 32;

/** Ana sayfadaki Asistan girişi: çubuğun üstünde Momo ve sözü. Kedi kapatıldıysa yalnızca alt başlık ve çubuk. */
export function AskMomo() {
  const hidden = useMomoHidden();
  const season = useOwnSeason();
  const waiting = useOwnSeasonWaiting();
  const [state, setState] = useState(() => momoState());
  const [focused, setFocused] = useState(false);
  // Sayfaya her dönüşte: az önce bir şey bitirildiyse sevinir, gece olduysa uyur.
  useFocusEffect(
    useCallback(() => {
      setState(momoState());
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const gear = useFinishedGear(state.mood === "happy");
  const lines = LINES[state.mood];
  const line = t(lines[state.turn % lines.length]);
  return (
    <>
      {hidden ? <Text style={styles.subtitle}>{t("home.subtitle")}</Text> : null}
      <Link href="/assistant" asChild>
        <Pressable
          style={({ pressed }) => pressed && { opacity: 0.8 }}
          accessibilityRole="button"
          accessibilityLabel={hidden ? t("home.ask") : `${line} ${t("momo.ask")}`}
        >
          {/* Tercih ve destekçi teması okunana kadar yeri boş durur: sayfa sonradan kaymasın. */}
          {hidden ? null : (
            <View style={styles.perch}>
              {hidden === null || waiting ? null : (
                <>
                  <View style={styles.bubble} testID="momo-line">
                    <Text style={styles.line} numberOfLines={3}>
                      {line}
                    </Text>
                  </View>
                  <MomoCat
                    size={CAT}
                    mood={state.mood}
                    season={season}
                    gear={gear}
                    mirror
                    gestures={focused ? MOMO_GESTURES : undefined}
                  />
                </>
              )}
            </View>
          )}
          <View style={[styles.bar, hidden && styles.barAlone]}>
            <Ionicons name="sparkles" size={18} color={colors.accent} />
            <Text style={styles.ask}>{t(hidden ? "home.ask" : "momo.ask")}</Text>
          </View>
        </Pressable>
      </Link>
    </>
  );
}

const styles = StyleSheet.create({
  subtitle: { color: colors.textMuted, fontSize: 15, paddingHorizontal: 20, marginTop: 4 },
  perch: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: ROOM,
    height: CAT,
    marginTop: 6,
    // İttiği kutu çubuğun önünden düşer.
    zIndex: 1,
    // Patiler çubuğun üst çizgisine basar.
    marginBottom: -3,
    paddingLeft: 20,
    // İttiği kutular çubuğun kenarında devrilir; bu değişirse onlar da: momo-popcorn.tsx SLIDE, lib/momo-nap.ts yerleri.
    paddingRight: 44,
  },
  bubble: {
    flexShrink: 1,
    marginRight: "auto",
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  line: { color: colors.text, fontSize: 14, lineHeight: 19 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: colors.surface,
    // Tek vurgu ana sayfadaki duruma özel kartta (yıl özeti / zevk); çubuk sakin kalır, simgesi vurgu renginde.
    borderWidth: 1,
    borderColor: colors.border,
  },
  barAlone: { marginTop: 16 },
  ask: { color: colors.textSoft, fontSize: 15, fontWeight: "600" },
});
