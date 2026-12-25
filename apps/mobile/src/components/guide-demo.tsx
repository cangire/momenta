import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import type { DemoItem, DemoStep } from "@/lib/guide-demos";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/reduced-motion";

export const STEP_MS = 3400;

/**
 * Rehber canlandırması: uygulamanın küçük bir örneğinde parmak doğru yere dokunur, sonraki karede sonucu görünür.
 * Kendiliğinden ilerler ve başa döner; dokununca sonraki adıma geçer. "Hareketi Azalt" açıksa kendiliğinden oynamaz.
 */
export function GuideDemo({ steps }: { steps: DemoStep[] }) {
  const still = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const playing = !still && !paused;

  useEffect(() => {
    if (!playing) return;
    // Dokunup ileri alınca süre baştan başlar (index bağımlılıkta).
    const timer = setTimeout(() => setIndex((i) => (i + 1) % steps.length), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, index, steps.length]);

  const step = steps[index];
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setIndex((i) => (i + 1) % steps.length)}
        feedback={false}
        accessibilityRole="button"
        // Ekran okuyucu tek tek kareleri değil, bütün adımları tek cümlede okur.
        accessibilityLabel={steps.map((s, i) => `${i + 1}. ${s.caption}`).join(". ")}
        accessibilityHint={t("guideDemo.next")}
      >
        <View style={styles.stage} pointerEvents="none">
          {step.items.map((item, i) => (
            <Enter key={`${index}-${i}`} order={i} still={still}>
              <Item item={item} still={still} />
            </Enter>
          ))}
        </View>
        <Text style={styles.caption}>{step.caption}</Text>
      </Pressable>
      <View style={styles.controls}>
        <View style={styles.dots}>
          {steps.map((s, i) => (
            <View key={s.caption} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
        {still ? null : (
          <Pressable
            onPress={() => setPaused((p) => !p)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t(paused ? "guideDemo.play" : "guideDemo.pause")}
          >
            <Ionicons name={paused ? "play" : "pause"} size={16} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Parçalar sırayla, hafifçe yükselerek belirir. */
function Enter({ order, still, children }: { order: number; still: boolean; children: ReactNode }) {
  const [p] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    const a = Animated.timing(p, {
      toValue: 1,
      duration: still ? 0 : 320,
      delay: still ? 0 : order * 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [p, order, still]);
  const translateY = p.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  return <Animated.View style={{ opacity: p, transform: [{ translateY }] }}>{children}</Animated.View>;
}

/** Parmak yazının üstünü örtmesin diye ortanın biraz altında durur. */
const REST = 16;

/** Dokunan (ya da yukarı kaydıran) parmak. Hedefin içine konur, ortasına gelir. */
function Finger({ still, swipe = false }: { still: boolean; swipe?: boolean }) {
  const [p] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (still) return;
    const a = Animated.sequence([
      Animated.delay(700),
      Animated.timing(p, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(p, { toValue: 2, duration: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]);
    a.start();
    return () => a.stop();
  }, [p, still]);
  const input = [0, 1, 2];
  const move = swipe
    ? { transform: [{ translateY: p.interpolate({ inputRange: input, outputRange: [50, 30, -40] }) }] }
    : {
        transform: [
          { translateX: p.interpolate({ inputRange: input, outputRange: [34, 0, 0] }) },
          { translateY: p.interpolate({ inputRange: input, outputRange: [44 + REST, REST, REST] }) },
        ],
      };
  const ring = {
    opacity: p.interpolate({ inputRange: [0, 1, 1.2, 2], outputRange: [0, 0, 0.7, 0] }),
    transform: [
      { translateY: REST },
      { scale: p.interpolate({ inputRange: input, outputRange: [0.6, 0.6, 2.2] }) },
    ],
  };
  return (
    <View style={styles.fingerBox}>
      {swipe || still ? null : <Animated.View style={[styles.ring, ring]} />}
      <Animated.View
        style={[styles.finger, { opacity: p.interpolate({ inputRange: [0, 0.3, 2], outputRange: [0, 1, 1] }) }, move]}
      />
    </View>
  );
}

function Item({ item, still }: { item: DemoItem; still: boolean }) {
  switch (item.kind) {
    case "row":
      return (
        <View style={styles.row}>
          <View style={styles.cover}>
            <Ionicons name={item.icon} size={18} color={colors.accent} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {item.title}
            </Text>
            {item.sub ? (
              <Text style={styles.rowSub} numberOfLines={1}>
                {item.sub}
              </Text>
            ) : null}
          </View>
          {item.mark || item.tap ? (
            <View>
              <Ionicons name={item.mark ?? "chevron-forward"} size={22} color={colors.accent} />
              {item.tap ? <Finger still={still} /> : null}
            </View>
          ) : null}
        </View>
      );
    case "chips":
      return (
        <View style={styles.chips}>
          {item.labels.map((label, i) => (
            <View key={label} style={[styles.chip, item.on?.includes(i) && styles.on]}>
              <Text style={styles.chipText}>{label}</Text>
              {item.tap === i ? <Finger still={still} /> : null}
            </View>
          ))}
        </View>
      );
    case "button":
      return (
        <View style={[styles.button, (item.on || item.tap) && styles.on]}>
          {item.icon ? <Ionicons name={item.icon} size={16} color={colors.text} /> : null}
          <Text style={styles.buttonText}>{item.label}</Text>
          {item.tap ? <Finger still={still} /> : null}
        </View>
      );
    case "bubble":
      return (
        <View style={[styles.bubble, item.mine && styles.bubbleMine]}>
          {item.hidden ? <Ionicons name="eye-off" size={14} color={colors.text} /> : null}
          <Text style={styles.bubbleText}>{item.text}</Text>
        </View>
      );
    case "note":
      return (
        <View style={styles.row}>
          <Ionicons name="notifications" size={20} color={colors.accent} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{item.title}</Text>
            {item.body ? <Text style={styles.rowSub}>{item.body}</Text> : null}
          </View>
        </View>
      );
    case "posters":
      return (
        <View style={styles.posters}>
          {Array.from({ length: item.count }, (_, i) => (
            <View key={i} style={[styles.poster, i === 0 && styles.on]} />
          ))}
        </View>
      );
    case "stars":
      return (
        <View style={styles.chips}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Ionicons key={n} name={n <= item.value ? "star" : "star-outline"} size={24} color={colors.star} />
          ))}
        </View>
      );
    case "progress":
      return (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(item.value * 100)}%` }]} />
        </View>
      );
    case "days":
      return (
        <View style={styles.days}>
          {Array.from({ length: 14 }, (_, i) => (
            <View key={i} style={[styles.day, item.marks[i] && styles.on]}>
              {item.marks[i] ? (
                <Ionicons name={item.marks[i]} size={14} color={colors.text} />
              ) : (
                <Text style={styles.rowSub}>{i + 1}</Text>
              )}
            </View>
          ))}
        </View>
      );
    case "scene":
      return (
        <View style={styles.scene}>
          <Ionicons name={item.icon} size={30} color={colors.accent} />
          {item.text ? <Text style={styles.sceneText}>{item.text}</Text> : null}
          {item.swipe ? <Finger still={still} swipe /> : null}
        </View>
      );
  }
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  flex: { flex: 1 },
  // Yükseklik sabit: kareler değişirken altındaki yazı zıplamasın.
  stage: {
    minHeight: 196,
    borderRadius: 14,
    backgroundColor: colors.bg,
    padding: 16,
    gap: 12,
    justifyContent: "center",
    overflow: "hidden",
  },
  caption: { color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: "700", marginTop: 12, minHeight: 44 },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 20 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { width: 22, backgroundColor: colors.accent },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
  },
  cover: {
    width: 34,
    height: 44,
    borderRadius: 6,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  rowSub: { color: colors.textMuted, fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  chip: { borderRadius: 999, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  on: { backgroundColor: colors.accentFill },
  button: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 8,
    borderRadius: 999,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: "800" },
  bubble: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    maxWidth: "85%",
    borderRadius: 16,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: colors.accentFill },
  bubbleText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  posters: { flexDirection: "row", gap: 8, justifyContent: "center" },
  poster: { width: 50, height: 72, borderRadius: 8, backgroundColor: colors.surface },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surface, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" },
  day: {
    width: "12%",
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  scene: {
    alignSelf: "center",
    width: 130,
    height: 164,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 10,
  },
  sceneText: { color: colors.text, fontSize: 15, fontWeight: "800", textAlign: "center" },
  fingerBox: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  finger: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.text,
    opacity: 0.9,
    borderWidth: 3,
    borderColor: colors.accent,
  },
  ring: { position: "absolute", width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.text },
});
