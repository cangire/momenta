import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";

/** "Bitirdin / Okudun / Dinledin" hâli: belirgin yeşil kutu. `pop`: az önce işaretlendi, küçük bir sıçramayla gelir. */
export function FinishedBanner({ title, sub, pop = false }: { title: string; sub?: string | null; pop?: boolean }) {
  const [scale] = useState(() => new Animated.Value(pop ? 0.85 : 1));
  useEffect(() => {
    if (pop) Animated.spring(scale, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [pop, scale]);
  return (
    <Animated.View style={[styles.box, { transform: [{ scale }] }]} testID="finished-banner">
      <Ionicons name="checkmark-circle" size={30} color={colors.ok} />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.ok,
    backgroundColor: colors.bg,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.ok, fontSize: 18, fontFamily: fonts.display },
  sub: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
});
