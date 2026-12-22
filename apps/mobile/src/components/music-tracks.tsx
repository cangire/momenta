import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaDetail } from "@momenta/shared";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";

type Track = NonNullable<MediaDetail["tracks"]>[number];

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** Tek oynatıcıyla şarkı listesi: dokununca 30 sn önizleme çalar, tekrar dokununca durur. */
function usePreviewPlayer() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<number | null>(null);

  useEffect(() => {
    // Telefon sessizdeyken de çalsın (iOS).
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  const playing = status.playing && !status.didJustFinish ? current : null;

  function toggle(track: { id: number; previewUrl: string | null }) {
    if (current === track.id && status.playing) {
      player.pause();
      return;
    }
    // Apple Music önizlemeleri (30 sn) kalıcı link: doğrudan çalınır.
    const url = track.previewUrl;
    if (!url) return;
    player.replace({ uri: url });
    player.play();
    setCurrent(track.id);
  }

  return { playing, toggle, progress: status.duration ? status.currentTime / status.duration : 0 };
}

function PlayIcon({ active }: { active: boolean }) {
  return <Ionicons name={active ? "pause-circle" : "play-circle"} size={28} color={colors.accent} />;
}

export function MusicTracks({ detail }: { detail: MediaDetail }) {
  const { playing, toggle, progress } = usePreviewPlayer();

  // Tek şarkı: büyük önizleme düğmesi.
  if (detail.musicKind === "track" && detail.previewUrl) {
    const single = { id: detail.appleMusicId ?? 0, previewUrl: detail.previewUrl };
    const active = playing === single.id;
    return (
      <Pressable onPress={() => toggle(single)} style={({ pressed }) => [styles.single, pressed && { opacity: 0.7 }]}>
        <PlayIcon active={active} />
        <View style={styles.flex}>
          <Text style={styles.singleText}>{active ? t("musicTracks.playing") : t("musicTracks.listenPreview")}</Text>
          {active ? (
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  const tracks = detail.tracks ?? [];
  if (tracks.length === 0) return null;
  return (
    <>
      <Text style={styles.sectionTitle}>{t("musicTracks.songs")}</Text>
      <Text style={styles.hint}>
        {t("musicTracks.tapHint")} {t("musicTracks.previewCredit")}
      </Text>
      <View style={styles.list}>
        {tracks.map((track: Track) => {
          const active = playing === track.id;
          return (
            <Pressable
              key={track.id}
              onPress={() => toggle(track)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.pos}>{track.position}</Text>
              <View style={styles.flex}>
                <Text style={[styles.trackTitle, active && styles.trackTitleOn]} numberOfLines={1}>
                  {track.title}
                </Text>
                {active ? (
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
                  </View>
                ) : null}
              </View>
              <Text style={styles.duration}>{fmt(track.durationSec)}</Text>
              <PlayIcon active={active} />
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 6 },
  sectionTitle: { color: colors.text, fontSize: 19, fontFamily: fonts.display, paddingHorizontal: 20, marginTop: 28 },
  hint: { color: colors.textMuted, fontSize: 12, paddingHorizontal: 20, marginTop: 2 },
  list: { marginTop: 8, paddingHorizontal: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pos: { color: colors.textMuted, fontSize: 13, width: 20, textAlign: "right" },
  trackTitle: { color: colors.text, fontSize: 15 },
  trackTitleOn: { color: colors.accent, fontWeight: "700" },
  duration: { color: colors.textMuted, fontSize: 12 },
  bar: { height: 3, borderRadius: 2, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 3, backgroundColor: colors.accent },
  single: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  singleText: { color: colors.text, fontSize: 15, fontWeight: "700" },
});
