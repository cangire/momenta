import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { TextField } from "@/components/form";
import { TEXT_COLORS } from "@/components/meme-canvas";
import { Pressable } from "@/components/pressable";
import type { TimedOverlay } from "@/components/timed-overlays";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

const MAX = 12;
const STEP = 0.5;
const POSITIONS = [
  { key: "top", y: 0.14 },
  { key: "middle", y: 0.5 },
  { key: "bottom", y: 0.86 },
] as const;
const QUICK_STICKERS = ["😂", "🔥", "💀", "😭", "👀", "❤️", "💯", "🤯"];
const round = (v: number) => Math.round(v * 2) / 2;

/**
 * Videolu memede zamanlı yazı / çıkartma ekle (Üretici). Her öğenin başlangıç ve bitiş saniyesi, konumu (üst / orta
 * / alt), rengi var; paylaşılan memede video oynarken o aralıkta görünür.
 */
export function TimedOverlayEditor({
  value,
  onChange,
  duration,
}: {
  value: TimedOverlay[];
  onChange: (v: TimedOverlay[]) => void;
  /** Kesit / video süresi (sn). */
  duration: number;
}) {
  const max = Math.max(1, round(duration));
  const add = (kind: TimedOverlay["kind"], text: string) => {
    if (value.length >= MAX) return;
    const start = 0;
    onChange([
      ...value,
      {
        kind,
        text,
        x: 0.5,
        y: kind === "text" ? 0.86 : 0.5,
        size: kind === "text" ? 0.08 : 0.16,
        start,
        end: Math.min(max, start + 3),
      },
    ]);
  };
  const set = (i: number, patch: Partial<TimedOverlay>) =>
    onChange(value.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  return (
    <View style={styles.box}>
      <Text style={styles.title}>{t("timedOverlay.title")}</Text>
      <Text style={styles.hint}>{t("timedOverlay.hint")}</Text>
      {value.map((o, i) => (
        <View key={i} style={styles.item}>
          <View style={styles.row}>
            {o.kind === "text" ? (
              <View style={styles.flex}>
                <TextField value={o.text} onChangeText={(v) => set(i, { text: v })} maxLength={80} />
              </View>
            ) : (
              <Text style={styles.emoji}>{o.text}</Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.delete")}
              onPress={() => onChange(value.filter((_, j) => j !== i))}
              hitSlop={8}
            >
              <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
          <View style={styles.row}>
            <Stepper
              label={t("timedOverlay.start")}
              value={o.start}
              onChange={(v) => set(i, { start: Math.min(v, o.end - STEP) })}
              min={0}
              max={max - STEP}
            />
            <Stepper
              label={t("timedOverlay.end")}
              value={o.end}
              onChange={(v) => set(i, { end: Math.max(v, o.start + STEP) })}
              min={STEP}
              max={max}
            />
          </View>
          <View style={styles.row}>
            {POSITIONS.map((p) => (
              <Pressable key={p.key} onPress={() => set(i, { y: p.y })} style={styles.chip}>
                <Text style={[styles.chipText, Math.abs(o.y - p.y) < 0.01 && { color: colors.accent }]}>
                  {t(`timedOverlay.${p.key}`)}
                </Text>
              </Pressable>
            ))}
            {o.kind === "text" ? (
              <Pressable onPress={() => set(i, { boxed: !o.boxed })} style={styles.chip}>
                <Text style={[styles.chipText, o.boxed && { color: colors.accent }]}>{t("memeNew.box")}</Text>
              </Pressable>
            ) : null}
          </View>
          {o.kind === "text" ? (
            <View style={styles.row}>
              {TEXT_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => set(i, { color: c })}
                  style={[styles.swatch, { backgroundColor: c }, (o.color ?? "#ffffff") === c && styles.swatchOn]}
                />
              ))}
            </View>
          ) : null}
        </View>
      ))}
      {value.length < MAX ? (
        <View style={styles.row}>
          <Pressable onPress={() => add("text", t("memeNew.text"))} style={styles.addBtn}>
            <Ionicons name="text" size={16} color={colors.accent} />
            <Text style={styles.addText}>{t("timedOverlay.addText")}</Text>
          </Pressable>
          {QUICK_STICKERS.map((e) => (
            <Pressable key={e} onPress={() => add("sticker", e)} hitSlop={4}>
              <Text style={styles.quick}>{e}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Stepper({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
}) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.a11y.decrease")}
        onPress={() => onChange(Math.max(min, round(value - STEP)))}
        hitSlop={6}
      >
        <Ionicons name="remove-circle-outline" size={22} color={colors.text} />
      </Pressable>
      <Text style={styles.stepValue}>{value.toFixed(1)} sn</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.a11y.increase")}
        onPress={() => onChange(Math.min(max, round(value + STEP)))}
        hitSlop={6}
      >
        <Ionicons name="add-circle-outline" size={22} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  item: { gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 10 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  flex: { flex: 1 },
  emoji: { flex: 1, fontSize: 28 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.border },
  swatchOn: { borderWidth: 3, borderColor: colors.accent },
  stepper: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  stepValue: { color: colors.text, fontSize: 13, fontWeight: "800", minWidth: 48, textAlign: "center" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  addText: { color: colors.accent, fontSize: 13, fontWeight: "800" },
  quick: { fontSize: 24 },
});
