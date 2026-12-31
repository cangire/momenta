import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { DenizCat } from "@/components/deniz-cat";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { denizState, useDenizHidden, type DenizMood } from "@/lib/deniz";
import { DENIZ_GESTURES } from "@/lib/deniz-gesture";
import { t, type TKey } from "@/lib/i18n";
import { useOwnSeason } from "@/lib/own-season";

const LINES: Record<DenizMood, TKey[]> = {
  idle: ["deniz.idle1", "deniz.idle2", "deniz.idle3", "deniz.idle4"],
  happy: ["deniz.happy1", "deniz.happy2", "deniz.happy3"],
  sleep: ["deniz.sleep1", "deniz.sleep2"],
};
const CAT = 84;

/** Ana sayfadaki Asistan girişi: çubuğun üstünde Deniz ve sözü. Kedi kapatıldıysa yalnızca alt başlık ve çubuk. */
export function AskDeniz() {
  const hidden = useDenizHidden();
  const season = useOwnSeason();
  const [state, setState] = useState(() => denizState());
  const [focused, setFocused] = useState(false);
  // Sayfaya her dönüşte: az önce bir şey bitirildiyse sevinir, gece olduysa uyur.
  useFocusEffect(
    useCallback(() => {
      setState(denizState());
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const lines = LINES[state.mood];
  const line = t(lines[state.turn % lines.length]);
  return (
    <>
      {hidden ? <Text style={styles.subtitle}>{t("home.subtitle")}</Text> : null}
      <Link href="/assistant" asChild>
        <Pressable
          style={({ pressed }) => pressed && { opacity: 0.8 }}
          accessibilityRole="button"
          accessibilityLabel={hidden ? t("home.ask") : `${line} ${t("deniz.ask")}`}
        >
          {/* Tercih okunana kadar yeri boş durur: sayfa sonradan kaymasın. */}
          {hidden ? null : (
            <View style={styles.perch}>
              {hidden === null ? null : (
                <>
                  <View style={styles.bubble}>
                    <Text style={styles.line} numberOfLines={2}>
                      {line}
                    </Text>
                  </View>
                  <DenizCat
                    size={CAT}
                    mood={state.mood}
                    season={season}
                    gestures={focused ? DENIZ_GESTURES : undefined}
                  />
                </>
              )}
            </View>
          )}
          <View style={[styles.bar, hidden && styles.barAlone]}>
            <Ionicons name="sparkles" size={18} color={colors.accent} />
            <Text style={styles.ask}>{t(hidden ? "home.ask" : "deniz.ask")}</Text>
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
    gap: 6,
    height: CAT,
    marginTop: 6,
    // İttiği kutu çubuğun önünden düşer.
    zIndex: 1,
    // Patiler çubuğun üst çizgisine basar.
    marginBottom: -3,
    paddingLeft: 20,
    paddingRight: 30,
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
