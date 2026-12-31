import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { getEpisodeTalks, type EpisodeTalk } from "@/lib/episode-talk";
import { t } from "@/lib/i18n";

/** Bölüm sayacının altında: gelinen bölümün yorumlarına götürür ("5. bölümü konuş · 3 yorum"). */
export function EpisodeTalkLink({ mediaId, season, episode }: { mediaId: string; season: number; episode: number }) {
  const [talks, setTalks] = useState<EpisodeTalk[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getEpisodeTalks(mediaId).then((r) => !cancelled && setTalks(r));
      return () => {
        cancelled = true;
      };
    }, [mediaId]),
  );
  if (!talks) return null;
  const count = talks.find((x) => x.season === season && x.episode === episode)?.count ?? 0;
  return (
    <Link href={{ pathname: "/episode", params: { media: mediaId, season, episode } }} asChild>
      <Pressable accessibilityRole="link" hitSlop={6} style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={styles.row}>
          <Ionicons name="chatbubble-ellipses-outline" size={17} color={colors.accent} />
          <Text style={styles.text}>{t("episodeTalk.open", { n: episode })}</Text>
          {count > 0 ? <Text style={styles.count}>{t("episodeTalk.comments", { count })}</Text> : null}
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 2 },
  text: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  count: { color: colors.textMuted, fontSize: 13 },
});
