import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AiReportButton } from "@/components/ai-report-button";
import { DenizCat } from "@/components/deniz-cat";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { setDenizTalking, useDenizHidden } from "@/lib/deniz";
import { onDenizMoment } from "@/lib/deniz-moment";
import { denizSays, takeTurn, type DenizSaying } from "@/lib/deniz-says";
import { useOwnSeason } from "@/lib/own-season";
import { logError } from "@/lib/report-error";

const SHOW_MS = 6000;

/**
 * Kütüphanede bir şey eklenince, ilerletilince ya da bitirilince Deniz ara sıra içerikle ilgili tek cümle söyler; yazı
 * kendiliğinden kaybolur, dokununca hemen kapanır. Üstte, başlık çubuğunun altında durur: bölüm ilerletme düğmeleri açıkta kalır. Günde en çok 5; kedi kapalıysa hiç. Bildirim değildir.
 */
export function DenizSays() {
  const hidden = useDenizHidden();
  const season = useOwnSeason();
  const { top } = useSafeAreaInsets();
  const [saying, setSaying] = useState<(DenizSaying & { happy: boolean }) | null>(null);
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (hidden !== false) return;
    let cancelled = false;
    // Hakkı okuyup yazan adımlar üst üste binmesin (art arda iki kayıt tek söz).
    let queue = Promise.resolve();
    const stop = onDenizMoment((m) => {
      queue = queue
        .then(async () => {
          const turn = await takeTurn();
          const next = turn === null ? null : await denizSays(m, turn);
          if (next && !cancelled) setSaying({ ...next, happy: m.kind === "completed" });
        })
        .catch((e) => logError(e, "deniz.says"));
    });
    return () => {
      cancelled = true;
      stop();
      setSaying(null);
    };
  }, [hidden]);

  useEffect(() => {
    setDenizTalking(!!saying);
    return () => setDenizTalking(false);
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
      style={[styles.wrap, { top: top + 52, opacity: fade }]}
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      testID="deniz-says"
    >
      <Pressable onPress={() => setSaying(null)} accessibilityRole="button" style={styles.card}>
        <DenizCat size={54} mood={saying.happy ? "happy" : "idle"} season={season} />
        <Text style={styles.text}>{saying.text}</Text>
        {saying.ai ? <AiReportButton feature="deniz" output={saying.text} compact /> : null}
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
    paddingLeft: 10,
    paddingRight: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 19 },
});
