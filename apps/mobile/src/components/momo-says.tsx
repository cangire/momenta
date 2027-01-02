import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AiReportButton } from "@/components/ai-report-button";
import { MomoCat } from "@/components/momo-cat";
import { Pressable } from "@/components/pressable";
import { colors, night } from "@/constants/colors";
import { setMomoTalking, useMomoHidden, useMomoQuiet } from "@/lib/momo";
import { gearFor } from "@/lib/momo-gear";
import { onMomoMoment } from "@/lib/momo-moment";
import { momoSays, takeTurn, type MomoSaying } from "@/lib/momo-says";
import { momoTopic, rememberSaid } from "@/lib/momo-topic";
import { useOwnSeason } from "@/lib/own-season";
import { useReducedMotion } from "@/lib/reduced-motion";
import { logError } from "@/lib/report-error";

const SHOW_MS = 6000;
const CAT = 80;

/**
 * Kütüphanede bir şeye başlanınca, sezonu ya da kendisi bitince Momo içerikle ilgili tek cümle söyler; yazı
 * kendiliğinden kaybolur, dokununca hemen kapanır. Altta, menünün üstünde ve sayfadaki kutulardan belirgin durur
 * (üstte gözden kaçıyordu). Günde en çok 5; kedi ya da yorumları kapalıysa hiç (sunucuya da gidilmez). Bildirim
 * değildir.
 */
export function MomoSays() {
  const hidden = useMomoHidden();
  const quiet = useMomoQuiet();
  const season = useOwnSeason();
  const { bottom } = useSafeAreaInsets();
  const [saying, setSaying] = useState<(MomoSaying & { happy: boolean }) | null>(null);
  const still = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (hidden !== false || quiet !== false) return;
    let cancelled = false;
    // Hakkı okuyup yazan adımlar üst üste binmesin (art arda iki kayıt tek söz).
    let queue = Promise.resolve();
    const stop = onMomoMoment((m) => {
      queue = queue
        .then(async () => {
          const topic = await momoTopic(m);
          const turn = topic ? await takeTurn() : null;
          const next = topic && turn !== null ? await momoSays(topic, turn) : null;
          if (!next || cancelled) return;
          setSaying({ ...next, happy: m.kind === "completed" });
          await rememberSaid(topic!, next.text);
        })
        .catch((e) => logError(e, "momo.says"));
    });
    return () => {
      cancelled = true;
      stop();
      setSaying(null);
    };
  }, [hidden, quiet]);

  useEffect(() => {
    setMomoTalking(!!saying);
    return () => setMomoTalking(false);
  }, [saying]);

  useEffect(() => {
    if (!saying) return;
    fade.setValue(0);
    const to = (toValue: number, duration: number) =>
      Animated.timing(fade, { toValue, duration, useNativeDriver: true });
    const show = to(1, 220);
    show.start();
    const timer = setTimeout(() => to(0, 400).start(() => setSaying((cur) => (cur === saying ? null : cur))), SHOW_MS);
    return () => {
      clearTimeout(timer);
      show.stop();
    };
  }, [saying, fade]);

  if (!saying) return null;
  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          bottom: bottom + 64,
          opacity: fade,
          // Aşağıdan yükselir; hareket azaltıldıysa yalnızca belirir.
          transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [still ? 0 : 40, 0] }) }],
        },
      ]}
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      testID="momo-says"
    >
      <Pressable onPress={() => setSaying(null)} accessibilityRole="button" style={styles.card}>
        <View style={styles.cat}>
          <MomoCat
            size={CAT}
            mood={saying.happy ? "happy" : "idle"}
            season={season}
            gear={saying.happy && saying.type ? gearFor(saying.type) : null}
          />
        </View>
        <Text style={styles.text}>{saying.text}</Text>
        {saying.ai ? <AiReportButton feature="momo" output={saying.text} compact /> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 12,
    paddingRight: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: night.accent,
    backgroundColor: colors.raised,
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  /** Kulakları kutunun üstünden taşar; uzun cümlede de dibe oturur. */
  cat: { alignSelf: "flex-end", marginTop: -18 },
  text: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 21, fontWeight: "600" },
});
