import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, ScrollView, Text, View } from "react-native";

import { Button } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { CROPS, FILTERS, FRAMES, type FilterKey } from "@/lib/editor-presets";
import { t } from "@/lib/i18n";
import type { CropRegion } from "@/lib/meme-fx";

import { styles } from "./styles";

export function AdvancedPanel({
  blank,
  filter,
  setFilter,
  crop,
  setCrop,
  setRegion,
  frame,
  setFrame,
  shareStory,
}: {
  blank: boolean;
  filter: FilterKey;
  setFilter: (f: FilterKey) => void;
  crop: number | null;
  setCrop: (c: number | null) => void;
  setRegion: (r: CropRegion | null) => void;
  frame: string | null;
  setFrame: (f: string | null) => void;
  shareStory: () => void;
}) {
  return (
    <View style={styles.panel}>
      {!blank ? (
        <>
          <Text style={styles.rowTitle}>{t("editor.filter")}</Text>
          <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colors}>
            {FILTERS.map((f) => (
              <Pressable key={f.key} onPress={() => setFilter(f.key)} style={styles.chip}>
                <Text style={[styles.chipText, filter === f.key && { color: colors.accent }]}>
                  {t(`editor.filters.${f.key}`)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.rowTitle}>{t("editor.crop")}</Text>
          <View style={styles.colors}>
            {CROPS.map((c) => (
              <Pressable
                key={c.key}
                onPress={() => {
                  setCrop(c.ratio);
                  setRegion(null);
                }}
                style={styles.chip}
              >
                <Text style={[styles.chipText, crop === c.ratio && { color: colors.accent }]}>
                  {c.ratio === null ? "↺" : c.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.rowTitle}>{t("editor.frame")}</Text>
      <View style={styles.colors}>
        {FRAMES.map((f, i) => (
          <Pressable
            key={String(f)}
            onPress={() => setFrame(f)}
            accessibilityLabel={f === null ? t("common.a11y.noFrame") : t("common.a11y.frameOption", { n: i })}
            accessibilityState={{ selected: frame === f }}
            style={[
              styles.swatch,
              { backgroundColor: f ?? "transparent", borderColor: colors.border },
              frame === f && styles.swatchOn,
            ]}
          >
            {f === null ? <Ionicons name="close" size={16} color={colors.textMuted} /> : null}
          </Pressable>
        ))}
      </View>
      {Platform.OS === "ios" ? (
        <>
          <Button variant="ghost" title={t("editor.shareStory")} onPress={shareStory} />
          <Text style={styles.muted}>{t("editor.shareStoryHint")}</Text>
        </>
      ) : null}
    </View>
  );
}
