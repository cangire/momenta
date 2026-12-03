import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaDetail } from "@momenta/shared";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

type Track = NonNullable<MediaDetail["tracks"]>[number];

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/**
 * Deezer önizleme linkleri imzalı ve birkaç saatte eskiyor; detay ise 24 saat önbellekte.
 * Bu yüzden çalmadan hemen önce şarkının güncel linkini Deezer'dan alıyoruz.
 */
async function freshPreview(trackId: number, fallback: string | null): Promise<string | null> {
  try {
    const res = await fetch(`https://api.deezer.com/track/${trackId}`);
    const d = (await res.json()) as { preview?: string };
    return d.preview || fallback;
  } catch {
    return fallback;
  }
}

/** Tek oynatıcıyla şarkı listesi: dokununca 30 sn önizleme çalar, tekrar dokununca durur. */
function usePreviewPlayer() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<number | null>(null);
  const [loading, setLoading] = useState<number | null>(null);

  useEffect(() => {
    // Telefon sessizdeyken de çalsın (iOS).
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  const playing = status.playing && !status.didJustFinish ? current : null;

  async function toggle(track: { id: number; previewUrl: string | null }) {
    if (current === track.id && status.playing) {
      player.pause();
      return;
    }
    setLoading(track.id);
    const url = await freshPreview(track.id, track.previewUrl);
    setLoading(null);
    if (!url) return;
    player.replace({ uri: url });
    player.play();
    setCurrent(track.id);
  }

  return { playing, loading, toggle, progress: status.duration ? status.currentTime / status.duration : 0 };
}

function PlayIcon({ active, loading }: { active: boolean; loading: boolean }) {
  if (loading) return <ActivityIndicator size="small" color={colors.accent} />;
  return <Ionicons name={active ? "pause-circle" : "play-circle"} size={28} color={colors.accent} />;
}

export function MusicTracks({ detail }: { detail: MediaDetail }) {
  const { playing, loading, toggle, progress } = usePreviewPlayer();

  // Tek şarkı: büyük önizleme düğmesi.
  if (detail.musicKind === "track" && detail.deezerId) {
    const single = { id: detail.deezerId, previewUrl: detail.previewUrl ?? null };
    const active = playing === single.id;
    return (
      <Pressable onPress={() => toggle(single)} style={({ pressed }) => [styles.single, pressed && { opacity: 0.7 }]}>
        <PlayIcon active={active} loading={loading === single.id} />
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
              <PlayIcon active={active} loading={loading === track.id} />
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 6 },
  sectionTitle: { color: colors.text, fontSize: 19, fontWeight: "800", paddingHorizontal: 20, marginTop: 28 },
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
