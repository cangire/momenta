import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaDetail } from "@momenta/shared";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { formatDate, t } from "@/lib/i18n";

type Episode = NonNullable<MediaDetail["podcastEpisodes"]>[number];

const PAGE = 15;

function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

function length(sec: number | null) {
  if (!sec) return null;
  const m = Math.round(sec / 60);
  return m >= 60 ? t("podcast.hoursMinutes", { h: Math.floor(m / 60), m: m % 60 }) : t("podcast.minutes", { count: m });
}

const dateLabel = (iso: string | null) =>
  iso ? formatDate(iso, { day: "numeric", month: "long", year: "numeric" }) : null;

/** Podcast bölümleri: tek oynatıcıyla tam bölüm dinleme, 15 sn ileri/geri, açıklama. */
export function PodcastEpisodes({ detail }: { detail: MediaDetail }) {
  const episodes = detail.podcastEpisodes ?? [];
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  if (episodes.length === 0) return null;

  function toggle(e: Episode) {
    if (!e.audioUrl) return;
    if (current === e.id) {
      if (status.playing) player.pause();
      else player.play();
      return;
    }
    player.replace({ uri: e.audioUrl });
    player.play();
    setCurrent(e.id);
  }

  const seek = (delta: number) => player.seekTo(Math.max(0, status.currentTime + delta));

  return (
    <>
      <Text style={styles.sectionTitle}>
        {t("podcast.episodes")}
        {detail.episodeCount ? <Text style={styles.count}> {detail.episodeCount}</Text> : null}
      </Text>
      <View style={styles.list}>
        {episodes.slice(0, shown).map((e) => {
          const active = current === e.id;
          const playing = active && status.playing;
          const meta = [dateLabel(e.date), length(e.durationSec)].filter(Boolean).join(" · ");
          return (
            <View key={e.id} style={styles.item}>
              <View style={styles.row}>
                <Pressable style={styles.flex} onPress={() => setExpanded(expanded === e.id ? null : e.id)}>
                  <Text
                    style={[styles.title, active && styles.titleOn]}
                    numberOfLines={expanded === e.id ? undefined : 2}
                  >
                    {e.title}
                  </Text>
                  {meta ? <Text style={styles.meta}>{meta}</Text> : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={playing ? t("common.a11y.pause") : t("common.a11y.play")}
                  onPress={() => toggle(e)}
                  disabled={!e.audioUrl}
                  hitSlop={8}
                >
                  {active && status.isBuffering && !status.playing ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <Ionicons
                      name={playing ? "pause-circle" : "play-circle"}
                      size={34}
                      color={e.audioUrl ? colors.accent : colors.border}
                    />
                  )}
                </Pressable>
              </View>

              {active ? (
                <View style={styles.player}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.a11y.rewind15")}
                    onPress={() => seek(-15)}
                    hitSlop={6}
                  >
                    <Ionicons name="play-back" size={18} color={colors.textSoft} />
                  </Pressable>
                  <Text style={styles.clock}>{clock(status.currentTime)}</Text>
                  <View style={styles.bar}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${status.duration ? Math.min(100, (status.currentTime / status.duration) * 100) : 0}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.clock}>{status.duration ? clock(status.duration) : "–"}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.a11y.forward15")}
                    onPress={() => seek(15)}
                    hitSlop={6}
                  >
                    <Ionicons name="play-forward" size={18} color={colors.textSoft} />
                  </Pressable>
                </View>
              ) : null}

              {expanded === e.id && e.description ? <Text style={styles.description}>{e.description}</Text> : null}
            </View>
          );
        })}
      </View>
      {shown < episodes.length ? (
        <Pressable onPress={() => setShown((n) => n + PAGE)} style={styles.more} hitSlop={6}>
          <Text style={styles.moreText}>{t("podcast.moreEpisodes")}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { color: colors.text, fontSize: 19, fontFamily: fonts.display, paddingHorizontal: 20, marginTop: 28 },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  list: { marginTop: 8, paddingHorizontal: 20 },
  item: { paddingVertical: 12, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: "600", lineHeight: 20 },
  titleOn: { color: colors.accent, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  player: { flexDirection: "row", alignItems: "center", gap: 10 },
  clock: { color: colors.textMuted, fontSize: 12, fontVariant: ["tabular-nums"] },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 4, backgroundColor: colors.accentFill },
  description: { color: colors.textSoft, fontSize: 13, lineHeight: 19 },
  more: { alignItems: "center", paddingVertical: 14 },
  moreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
});
