import { useEffect, useRef } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Sezon seçici: bulunulan sezon hep görünür (çok sezonlu dizide satır ona kayar), izlenen sezonlarda ✓. */
export function SeasonChips({
  seasons,
  current,
  finished,
  onSelect,
}: {
  seasons: number[];
  current: number;
  finished: boolean;
  onSelect: (season: number) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const lefts = useRef<Record<number, number>>({});
  const show = (n: number) =>
    scroll.current?.scrollTo({ x: Math.max(0, (lefts.current[n] ?? 0) - 60), animated: false });

  useEffect(() => show(current), [current]);

  return (
    <ScrollView ref={scroll} horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {seasons.map((count, i) => {
        const n = i + 1;
        const on = n === current;
        const watched = n < current || (finished && on);
        return (
          <Pressable
            key={n}
            onPress={() => !on && onSelect(n)}
            onLayout={(e) => {
              lefts.current[n] = e.nativeEvent.layout.x;
              if (on) show(n);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[styles.season, on && styles.seasonOn]}
          >
            <Text style={[styles.name, on && styles.textOn]}>{t("episodeProgress.seasonN", { n })}</Text>
            <Text style={[styles.count, on && styles.textOn]}>
              {watched ? "✓ " : ""}
              {t("episodeProgress.episodes", { count })}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8 },
  season: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  seasonOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  name: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  count: { color: colors.textMuted, fontSize: 12 },
  textOn: { color: colors.text },
});
