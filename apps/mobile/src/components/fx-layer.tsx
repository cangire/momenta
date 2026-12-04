import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { bubbleColor, type AnimKey, type BubbleKey } from "@/lib/meme-fx";

/** Hazır animasyonu döngüde oynatır (anim yoksa çocuğu olduğu gibi çizer). */
export function FxAnim({ anim, children }: { anim?: AnimKey | null; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (!anim) return;
    p.value = 0;
    const ease = Easing.inOut(Easing.quad);
    if (anim === "shake") {
      p.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 60 }),
          withTiming(-1, { duration: 120 }),
          withTiming(0, { duration: 60 }),
          withTiming(0, { duration: 500 }),
        ),
        -1,
      );
    } else if (anim === "flash") {
      p.value = withRepeat(withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 260 })), -1);
    } else {
      const ms = anim === "float" ? 1400 : anim === "wobble" ? 700 : anim === "pulse" ? 500 : 420;
      p.value = withRepeat(withTiming(1, { duration: ms, easing: ease }), -1, true);
    }
    return () => cancelAnimation(p);
  }, [anim, p]);

  const style = useAnimatedStyle(() => {
    const v = p.value;
    switch (anim) {
      case "shake":
        return { transform: [{ translateX: v * 7 }, { rotate: `${v * 4}deg` }] };
      case "bounce":
        return { transform: [{ translateY: -Math.abs(v) * 14 }] };
      case "pulse":
        return { transform: [{ scale: 1 + v * 0.14 }] };
      case "wobble":
        return { transform: [{ rotate: `${(v - 0.5) * 18}deg` }] };
      case "flash":
        return { opacity: 1 - v * 0.75 };
      case "float":
        return { transform: [{ translateY: (v - 0.5) * 10 }] };
      default:
        return {};
    }
  });
  if (!anim) return <>{children}</>;
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Çizgi roman tarzı abartılı tepki balonu: kalın siyah kenar, renkli zemin, kuyruk. */
export function FxBubble({
  kind,
  text,
  px,
  maxWidth,
}: {
  kind?: BubbleKey;
  text: string;
  px: number;
  maxWidth: number;
}) {
  const bg = bubbleColor(kind);
  const border = Math.max(2, px * 0.12);
  return (
    <View style={{ alignItems: "flex-start", transform: [{ rotate: "-4deg" }] }}>
      <View
        style={[
          styles.bubble,
          { backgroundColor: bg, borderWidth: border, borderRadius: px * 0.7, paddingHorizontal: px * 0.45, maxWidth },
        ]}
      >
        <Text style={[styles.bubbleText, { fontSize: px, lineHeight: px * 1.12 }]}>{text}</Text>
      </View>
      <View
        style={[
          styles.tail,
          {
            width: px * 0.7,
            height: px * 0.7,
            marginTop: -px * 0.42,
            marginLeft: px * 0.7,
            backgroundColor: bg,
            borderRightWidth: border,
            borderBottomWidth: border,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { borderColor: "#000", paddingVertical: 4, zIndex: 1 },
  bubbleText: { color: "#000", fontWeight: "900", textAlign: "center", userSelect: "none" },
  tail: { borderColor: "#000", transform: [{ rotate: "45deg" }, { skewX: "12deg" }] },
});
