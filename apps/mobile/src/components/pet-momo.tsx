import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { smooth, type Track } from "@/lib/momo-gesture";
import { nextPet, type Pet } from "@/lib/momo-pets";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

/** Son okşamadan sonra bu kadar sevinçli kalır, sonra karşılama yazısına döner. */
const GLOW_MS = 2800;
/** Uçan kalp, nota ya da ışıltılar: yana kayma ve boy (kedinin boyuna oran), gecikme (0-1). */
const FLOATS = [
  { x: -0.26, size: 0.13, wait: 0.12 },
  { x: 0.04, size: 0.17, wait: 0 },
  { x: 0.3, size: 0.12, wait: 0.22 },
];

/** Asistan ekranındaki Momo: dokununca sevilir. Her dokunuşta başka bir tepki verir (lib/momo-pets.ts). */
export function PetMomo({ size, season }: { size: number; season: Season | null }) {
  const still = useReducedMotion();
  // Boşken karşılama yazısı durur.
  const [pet, setPet] = useState<Pet | null>(null);
  const [love] = useState(() => new Animated.Value(1));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function stroke() {
    tap();
    const next = nextPet();
    setPet(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPet(null), GLOW_MS);
    if (still) return;
    love.setValue(0);
    Animated.timing(love, { toValue: 1, duration: next.ms, easing: Easing.linear, useNativeDriver: true }).start();
  }

  const play = (track: Track | undefined, rest: number, unit = 1) => {
    const [inputRange, value] = smooth(
      track ?? [
        [0, 1],
        [rest, rest],
      ],
    );
    return { inputRange, outputRange: value.map((v) => v * unit) };
  };
  const lean = play(pet?.lean, 0);
  const move = [
    { translateX: love.interpolate(play(pet?.x, 0, size)) },
    { translateY: love.interpolate(play(pet?.y, 0, size)) },
    { rotate: love.interpolate({ ...lean, outputRange: lean.outputRange.map((d) => `${d}deg`) }) },
    { scaleY: love.interpolate(play(pet?.squash, 1)) },
  ];
  return (
    <View style={styles.wrap}>
      <Pressable onPress={stroke} accessibilityRole="button" accessibilityLabel={t("momo.pet")} testID="pet-momo">
        <Animated.View style={[styles.ground, { transform: move }]}>
          <MomoCat
            size={size}
            mood={pet?.mood ?? "idle"}
            season={season}
            hops={false}
            act={pet?.gesture && !still ? { gesture: pet.gesture, at: love } : undefined}
          />
        </Animated.View>
        {pet && !still
          ? FLOATS.map((h) => (
              <Animated.View
                key={h.x}
                testID={`momo-${pet.icon}`}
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
                <Ionicons
                  name={pet.icon}
                  size={size * h.size}
                  color={pet.icon === "heart" ? colors.danger : colors.accent}
                />
              </Animated.View>
            ))
          : null}
      </Pressable>
      {/* Karşılama yazısı yerini korur: kısa söz gelince altındakiler zıplamasın. */}
      <View accessibilityLiveRegion="polite">
        <Text style={[styles.line, pet && styles.gone]} aria-hidden={!!pet}>
          {t("momo.hello")}
        </Text>
        {pet ? <Text style={[styles.line, styles.over]}>{t(pet.line)}</Text> : null}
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
