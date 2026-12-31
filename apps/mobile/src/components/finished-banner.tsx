import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { SeasonSparks } from "@/components/season-sparks";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { useMomoHidden, useMomoTalking } from "@/lib/momo";
import { gearFor } from "@/lib/momo-gear";
import { useOwnSeason } from "@/lib/own-season";
import { SEASONS, type Season } from "@/lib/supporter-theme";

/**
 * "Bitirdin / Okudun / Dinledin" hâli: belirgin yeşil kutu; destekçide seçtiği mevsimin renginde ve emojileriyle.
 * `pop`: az önce işaretlendi, küçük bir sıçramayla gelir ve kedi Momo kutunun ucunda sevinir (kapatılmadıysa).
 */
export function FinishedBanner({
  title,
  sub,
  pop = false,
  season: preview,
  type,
}: {
  title: string;
  sub?: string | null;
  pop?: boolean;
  /** Tema seçerken örnek göstermek için; verilmezse kullanıcının kendi teması. */
  season?: Season | null;
  /** Bitirilenin türü: Momo ona göre gözlük ya da kulaklık takar. */
  type?: MediaType;
}) {
  const own = useOwnSeason();
  const talking = useMomoTalking();
  const cat = useMomoHidden() === false && !talking && (pop || preview !== undefined);
  const season = preview === undefined ? own : preview;
  const [scale] = useState(() => new Animated.Value(pop ? 0.85 : 1));
  useEffect(() => {
    if (pop) Animated.spring(scale, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [pop, scale]);
  return (
    <Animated.View
      style={[
        styles.box,
        season && { backgroundColor: SEASONS[season].tint, borderColor: SEASONS[season].line },
        { transform: [{ scale }] },
      ]}
      testID="finished-banner"
    >
      {season ? <SeasonSparks key={season} season={season} pop={pop} /> : null}
      <Ionicons name="checkmark-circle" size={30} color={colors.ok} />
      <View style={styles.texts}>
        <Text style={[styles.title, season && styles.titleThemed]}>{title}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {cat ? (
        <View style={styles.cat}>
          <MomoCat size={62} mood="happy" season={season} gear={type ? gearFor(type) : null} />
        </View>
      ) : null}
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
    overflow: "hidden",
  },
  // Kutuyu büyütmesin: patileri alt kenara basar.
  cat: { marginVertical: -12, alignSelf: "flex-end" },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.ok, fontSize: 18, fontFamily: fonts.display },
  // Renkli zeminde yeşil yazı okunmuyor; onay işareti yeşil kalır.
  titleThemed: { color: colors.text },
  sub: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
});
