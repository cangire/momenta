import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { shortProvider } from "@/lib/labels";

/** İçeriğin Türkiye'deki platformu bilinmiyorsa gösterilen yaygın platformlar. */
const COMMON_WATCH_PROVIDERS = [
  "Netflix",
  "Amazon Prime Video",
  "Disney Plus",
  "HBO Max",
  "Exxen",
  "Gain",
  "TOD",
  "Tabii",
  "puhutv",
  "TV+",
  "Apple TV+",
  "MUBI",
  "YouTube",
];

/** "Nerede izliyorsun?": seçilene kadar platformlar açık durur; seçilince tek satıra iner, "Değiştir" yeniden açar. */
export function WatchProvider({
  value,
  done,
  options,
  onPick,
}: {
  value: string | null;
  /** Bitirilmiş: "İzlediğin yer". */
  done: boolean;
  options?: string[];
  /** Seçili olan yeniden seçilirse seçim kalkar. */
  onPick: (name: string) => void;
}) {
  const [changing, setChanging] = useState(false);
  const base = options?.length ? options : COMMON_WATCH_PROVIDERS;
  // Seçili platform listede yoksa (ör. içerik platformdan kalktı) yine görünsün.
  const list = value && !base.includes(value) ? [value, ...base] : base;
  const open = !value || changing;

  return (
    <View style={styles.block} testID="watch-provider">
      <View style={styles.head}>
        <Text style={styles.label}>
          {value
            ? t(done ? "libraryControls.watchedOn" : "libraryControls.watchingOn", { provider: value })
            : t("libraryControls.whereWatching")}
        </Text>
        {value ? (
          <Pressable onPress={() => setChanging(!changing)} accessibilityRole="button" hitSlop={10}>
            <Text style={styles.change}>{t(changing ? "common.close" : "libraryControls.changeWatch")}</Text>
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <View style={styles.row}>
          {list.map((p) => (
            <Pressable
              key={p}
              onPress={() => {
                setChanging(false);
                onPick(p);
              }}
              style={[styles.chip, value === p && styles.chipOn]}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityState={{ selected: value === p }}
            >
              <Text style={[styles.text, value === p && styles.textOn]}>{shortProvider(p)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { flexShrink: 1, color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  change: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 8, backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 5 },
  chipOn: { backgroundColor: colors.okFill },
  text: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  textOn: { color: colors.text },
});
