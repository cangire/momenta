import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Animated, Text, View, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

// Zemin hep siyah: gündüz görünümünde de gece renkleri.
import { night as colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { styles } from "./styles";

export const SWIPE_HINT_KEY = "reels.swipeHintDone";

/**
 * Kaydırma ipucu: verilen boşluğun ortasında yukarı doğru oynayan çift ok ve "Kaydır" yazısı. Dokunmaları almaz
 * (kaydırma alttaki alana geçer). Telefonda "Hareketi Azalt" açıksa ok kıpırdamaz; oynatıcının önüne konmaz, yalnızca videonun dışındaki boşlukta durur.
 */
export function SwipeHint({ style, row = false }: { style: ViewStyle; row?: boolean }) {
  const [anim] = useState(() => new Animated.Value(0));
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim, still]);
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [8, -8] });
  return (
    <View pointerEvents="none" style={[styles.hint, style, row && styles.hintRow]}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        <Ionicons name="chevron-up" size={22} color={colors.text} style={styles.hintChevron} />
        <Ionicons name="chevron-up" size={22} color={colors.text} style={styles.hintChevron} />
      </Animated.View>
      <Text style={styles.hintText}>{t(row ? "reels.swipeHintLong" : "reels.swipeHint")}</Text>
    </View>
  );
}
