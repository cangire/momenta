import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { useReducedMotion } from "@/lib/reduced-motion";

/** like / star: zıplar ve parçacık saçar; repeat: döner; pin: yerine saplanır; bell: çalar; check: zıplar. */
export type ReactionEffect = "like" | "star" | "repeat" | "pin" | "bell" | "check";

const DURATION: Record<ReactionEffect, number> = { like: 480, star: 520, repeat: 420, pin: 340, bell: 560, check: 360 };
const DOTS = [0, 60, 120, 180, 240, 300];
/** Basış ile durumun değişmesi arasında sunucu beklenebilir (takip); daha geç gelen değişiklik basıştan sayılmaz. */
const PRESS_WINDOW = 5000;

type Props = Omit<ComponentProps<typeof Pressable>, "children" | "onPress"> & {
  active: boolean;
  effect: ReactionEffect;
  icon: keyof typeof Ionicons.glyphMap;
  size: number;
  color: string;
  onPress: () => void;
  /** Simgenin yerine çizilir (ör. beklerken dönen gösterge). */
  placeholder?: ReactNode;
  /** Simgenin yanındaki sayı / yazı. */
  children?: ReactNode;
};

/**
 * Beğeni, yıldız gibi aç / kapa düğmesi. Hareket yalnızca kullanıcı basıp açınca oynar: sayfa yüklenirken ya da
 * geri dönünce gelen durum değişikliğinde simge yerinde durur. Kapatırken yalnızca hafifçe küçülüp döner.
 */
export function ReactionButton({
  active,
  effect,
  icon,
  size,
  color,
  onPress,
  placeholder,
  children,
  accessibilityState,
  ...props
}: Props) {
  // 1 = duruyor: bütün hareketler 1'de simgenin olağan hâline varır.
  const [p] = useState(() => new Animated.Value(1));
  const [turningOn, setTurningOn] = useState(false);
  const pressedAt = useRef(0);
  const still = useReducedMotion();

  useEffect(() => {
    const byUser = Date.now() - pressedAt.current < PRESS_WINDOW;
    pressedAt.current = 0;
    if (!byUser || still) return;
    p.setValue(0);
    const run = Animated.timing(p, {
      toValue: 1,
      duration: active ? DURATION[effect] : 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== "web",
    });
    run.start();
    return () => {
      run.stop();
      p.setValue(1);
    };
    // Yalnızca durum değişince: ayar ya da tür değişikliği hareketi başlatmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  function press() {
    pressedAt.current = Date.now();
    setTurningOn(!active);
    onPress();
  }

  const bursts = turningOn && (effect === "like" || effect === "star") && !still;
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      accessibilityState={{ selected: active, ...accessibilityState }}
      onPress={press}
    >
      {placeholder ?? (
        <View>
          {bursts
            ? DOTS.map((deg) => (
                <Animated.View
                  key={deg}
                  pointerEvents="none"
                  testID="reaction-dot"
                  style={[
                    styles.dot,
                    { backgroundColor: color, left: size / 2 - 2, top: size / 2 - 2 },
                    dotMotion(p, deg, size),
                  ]}
                />
              ))
            : null}
          <Animated.View style={{ transform: iconMotion(p, turningOn ? effect : "off", size) }}>
            <Ionicons name={icon} size={size} color={color} />
          </Animated.View>
        </View>
      )}
      {children}
    </Pressable>
  );
}

function dotMotion(p: Animated.Value, deg: number, size: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  const far = size * 1.15;
  const at = (v: number) => p.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, v * 0.35, v] });
  return {
    opacity: p.interpolate({ inputRange: [0, 0.2, 0.6, 1], outputRange: [0, 1, 1, 0] }),
    transform: [
      { translateX: at(Math.cos(rad) * far) },
      { translateY: at(Math.sin(rad) * far) },
      { scale: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.6, 1, 0.3] }) },
    ],
  };
}

function iconMotion(p: Animated.Value, effect: ReactionEffect | "off", size: number) {
  const pop = (peak: number) => ({
    scale: p.interpolate({ inputRange: [0, 0.18, 0.5, 0.78, 1], outputRange: [1, 0.65, peak, 0.94, 1] }),
  });
  const turn = (inputRange: number[], deg: number[]) => ({
    rotate: p.interpolate({ inputRange, outputRange: deg.map((d) => `${d}deg`) }),
  });
  switch (effect) {
    case "like":
      return [pop(1.4)];
    case "check":
      return [pop(1.2)];
    // Beş kollu yıldız 72°, çift ok 180° dönünce aynı görünür: hareket sıçramadan biter.
    case "star":
      return [pop(1.35), turn([0, 1], [0, 72])];
    case "repeat":
      return [turn([0, 1], [0, 180])];
    case "pin":
      return [
        { translateY: p.interpolate({ inputRange: [0, 0.4, 0.8, 1], outputRange: [0, -size * 0.4, 1, 0] }) },
        turn([0, 0.4, 0.8, 1], [0, -22, 0, 0]),
      ];
    case "bell":
      return [turn([0, 0.2, 0.4, 0.6, 0.8, 1], [0, 18, -15, 10, -6, 0])];
    case "off":
      return [{ scale: p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.82, 1] }) }];
  }
}

const styles = StyleSheet.create({
  dot: { position: "absolute", width: 4, height: 4, borderRadius: 2 },
});
