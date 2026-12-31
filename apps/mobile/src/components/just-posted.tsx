import Ionicons from "@expo/vector-icons/Ionicons";
import type { Meme } from "@momenta/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { getMeme } from "@/lib/memes";

/**
 * Paylaşımdan sonra akışın en üstünde: az önce paylaşılan meme / kesit ("Paylaşıldı"). Takip akışı kişinin kendi
 * paylaşımlarını göstermediği için ayrıca çizilir; kapatılabilir, dokununca memenin sayfası açılır.
 */
export function JustPosted({ memeId, onClose }: { memeId: string; onClose: () => void }) {
  const [meme, setMeme] = useState<{ id: string; data: Meme } | null>(null);
  useEffect(() => {
    let cancelled = false;
    getMeme(memeId)
      .then((m) => !cancelled && m && setMeme({ id: memeId, data: m }))
      .catch((e) => logError(e, "just-posted.load"));
    return () => {
      cancelled = true;
    };
  }, [memeId]);
  const m = meme?.id === memeId ? meme.data : null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.check}>
          <Ionicons name="checkmark" size={14} color={colors.bg} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.title}>{t("feed.justPosted")}</Text>
          <Text style={styles.hint}>{t("feed.justPostedHint")}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("common.close")}>
          <Ionicons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      {m ? (
        <Pressable onPress={() => router.push({ pathname: "/meme/[id]", params: { id: m.id } })}>
          <MemeView meme={m} spoiler={m.hasSpoiler} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
    padding: 12,
    marginBottom: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentFill,
  },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  hint: { color: colors.textMuted, fontSize: 12 },
});
