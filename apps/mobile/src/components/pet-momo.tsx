import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { tap } from "@/lib/haptics";
import { t, type TKey } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

/** Son okşamadan sonra bu kadar sevinçli kalır, sonra karşılama yazısına döner. */
const GLOW_MS = 2800;
const PETS: TKey[] = ["momo.pet1", "momo.pet2", "momo.pet3", "momo.pet4", "momo.pet5"];
/** Kalpler: yana kayma ve boy (kedinin boyuna oran), gecikme (0-1). */
const HEARTS = [
  { x: -0.26, size: 0.13, wait: 0.12 },
  { x: 0.04, size: 0.17, wait: 0 },
  { x: 0.3, size: 0.12, wait: 0.22 },
];

/** Asistan ekranındaki Momo: dokununca sevilir. Gözlerini kısar, kuyruğu hızlanır, kalpler uçar, mırlar. */
export function PetMomo({ size, season }: { size: number; season: Season | null }) {
  const still = useReducedMotion();
  const [pets, setPets] = useState(0);
  const [glow, setGlow] = useState(false);
  const [love] = useState(() => new Animated.Value(1));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function pet() {
    tap();
    setPets((n) => n + 1);
    setGlow(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setGlow(false), GLOW_MS);
    if (still) return;
    love.setValue(0);
    Animated.timing(love, { toValue: 1, duration: 1300, easing: Easing.linear, useNativeDriver: true }).start();
  }

  // Avuca doğru ezilip geri kalkar, başını sürter gibi iki yana yatar.
  const squash = love.interpolate({ inputRange: [0, 0.1, 0.26, 0.4, 1], outputRange: [1, 0.9, 1.04, 1, 1] });
  const lean = love.interpolate({
    inputRange: [0, 0.2, 0.45, 0.7, 0.9, 1],
    outputRange: ["0deg", "-5deg", "5deg", "-4deg", "0deg", "0deg"],
  });
  return (
    <View style={styles.wrap}>
      <Pressable onPress={pet} accessibilityRole="button" accessibilityLabel={t("momo.pet")} testID="pet-momo">
        <Animated.View style={[styles.ground, { transform: [{ rotate: lean }, { scaleY: squash }] }]}>
          <MomoCat size={size} mood={glow ? "happy" : "idle"} season={season} />
        </Animated.View>
        {glow && !still
          ? HEARTS.map((h) => (
              <Animated.View
                key={h.x}
                testID="momo-heart"
                pointerEvents="none"
                style={[
                  styles.heart,
                  {
                    left: size * (0.5 + h.x - h.size / 2),
                    opacity: love.interpolate({
                      inputRange: [0, h.wait + 0.01, h.wait + 0.1, 0.75, 1],
                      outputRange: [0, 0, 1, 1, 0],
                    }),
                    transform: [
                      {
                        translateY: love.interpolate({
                          inputRange: [0, h.wait + 0.01, 1],
                          outputRange: [size * 0.12, size * 0.12, -size * 0.3],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <Ionicons name="heart" size={size * h.size} color={colors.danger} />
              </Animated.View>
            ))
          : null}
      </Pressable>
      {/* Karşılama yazısı yerini korur: kısa söz gelince altındakiler zıplamasın. */}
      <View accessibilityLiveRegion="polite">
        <Text style={[styles.line, glow && styles.gone]} aria-hidden={glow}>
          {t("momo.hello")}
        </Text>
        {glow ? <Text style={[styles.line, styles.over]}>{t(PETS[(pets - 1) % PETS.length])}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: 10 },
  ground: { transformOrigin: "50% 100% 0" },
  heart: { position: "absolute", top: 0 },
  line: { color: colors.text, fontSize: 22, fontFamily: fonts.display, textAlign: "center" },
  gone: { opacity: 0 },
  over: { position: "absolute", left: 0, right: 0, top: 0 },
});
