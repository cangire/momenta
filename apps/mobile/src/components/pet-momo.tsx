import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { momoState } from "@/lib/momo";
import { LENGTH } from "@/lib/momo-gesture";
import { BACK_TO_BED, CALM_MS, nextPet, type Pet, wake } from "@/lib/momo-pets";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

/** Son okşamadan sonra bu kadar sevinçli kalır, sonra karşılama yazısına döner. */
const GLOW_MS = 2800;
const ICON_COLOR: Partial<Record<Pet["icon"], "danger" | "textMuted">> = {
  heart: "danger",
  flash: "danger",
  cloud: "textMuted",
};
/** Uçan kalp, nota, ışıltı; kızınca bulut ya da şimşek: yana kayma ve boy (kedinin boyuna oran), gecikme (0-1). */
const FLOATS = [
  { x: -0.26, size: 0.13, wait: 0.12 },
  { x: 0.04, size: 0.17, wait: 0 },
  { x: 0.3, size: 0.12, wait: 0.22 },
];

const sleeping = () => momoState().mood === "sleep";

/** Asistan ekranındaki Momo: dokununca sevilir. Her dokunuşta başka bir tepki verir, çok zorlanınca kızar; gece uyur, uyandırılınca söylenip geri yatar (lib/momo-pets.ts). */
export function PetMomo({ size, season }: { size: number; season: Season | null }) {
  const still = useReducedMotion();
  // Boşken karşılama yazısı durur.
  const [pet, setPet] = useState<Pet | null>(null);
  const [asleep, setAsleep] = useState(sleeping);
  const [love] = useState(() => new Animated.Value(1));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function react(next: Pet, then: () => void) {
    setPet(next);
    clearTimeout(timer.current);
    const lasts = next === BACK_TO_BED ? LENGTH.yawn : next.mood === "cross" ? CALM_MS : GLOW_MS;
    timer.current = setTimeout(then, lasts);
    if (still) return;
    love.setValue(0);
    Animated.timing(love, {
      toValue: 1,
      duration: LENGTH[next.gesture],
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
  }
  function rest() {
    setPet(null);
    setAsleep(sleeping());
  }
  function stroke() {
    tap();
    if (asleep) react(wake(), () => react(BACK_TO_BED, rest));
    else react(nextPet(), rest);
  }

  return (
    <View style={styles.wrap}>
      <Pressable onPress={stroke} accessibilityRole="button" accessibilityLabel={t("momo.pet")} testID="pet-momo">
        <MomoCat
          size={size}
          mood={pet?.mood ?? (asleep ? "sleep" : "idle")}
          season={season}
          lying={asleep && (!pet || pet === BACK_TO_BED)}
          act={pet && !still ? { gesture: pet.gesture, at: love } : undefined}
        />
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
                <Ionicons name={pet.icon} size={size * h.size} color={colors[ICON_COLOR[pet.icon] ?? "accent"]} />
              </Animated.View>
            ))
          : null}
      </Pressable>
      {/* Karşılama yazısı yerini korur: kısa söz gelince altındakiler zıplamasın. */}
      <View accessibilityLiveRegion="polite">
        <Text style={[styles.line, pet && styles.gone]} aria-hidden={!!pet}>
          {t(asleep ? "momo.asleep" : "momo.hello")}
        </Text>
        {pet ? <Text style={[styles.line, styles.over]}>{t(pet.line)}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: 10 },
  heart: { position: "absolute", top: 0 },
  line: { color: colors.text, fontSize: 22, fontFamily: fonts.display, textAlign: "center" },
  gone: { opacity: 0 },
  over: { position: "absolute", left: 0, right: 0, top: 0 },
});
