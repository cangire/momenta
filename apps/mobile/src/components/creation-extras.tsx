import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Linking, Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { YouTubePlayer } from "@/components/youtube-player";
import { colors } from "@/constants/colors";
import { getCreationExtras, linkLabel, type CreationExtras } from "@/lib/community";
import { t } from "@/lib/i18n";

/** YouTube bağlantısından video kimliği (watch?v=, youtu.be/, shorts/, embed/). */
export function youtubeId(url: string): string | null {
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url);
  return m ? m[1] : null;
}

/**
 * Eser sayfasının zengin kısmı: fragman / video, görsel galerisi (dokununca tam ekran), ekip ve emeği geçenler,
 * ek bağlantılar. Hiçbiri yoksa görünmez. `version` değişince yeniden yüklenir (düzenlemeden dönünce).
 */
export function CreationExtrasView({ creationId, version }: { creationId: string; version: number }) {
  const [x, setX] = useState<CreationExtras | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const { width } = useWindowDimensions();

  useEffect(() => {
    let active = true;
    getCreationExtras(creationId)
      .then((e) => active && setX(e))
      .catch((e) => logError(e, "creation-extras.load"));
    return () => {
      active = false;
    };
  }, [creationId, version]);

  if (!x) return null;
  const yt = x.videoUrl ? youtubeId(x.videoUrl) : null;
  const videoW = width - 40;

  return (
    <View style={styles.box}>
      {x.videoUrl ? (
        yt ? (
          <View style={[styles.video, { width: videoW, height: (videoW * 9) / 16 }]}>
            {playing ? (
              <YouTubePlayer videoId={yt} muted={false} />
            ) : (
              <Pressable onPress={() => setPlaying(true)} style={StyleSheet.absoluteFill}>
                <Image
                  source={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
                <View style={styles.playShade}>
                  <Ionicons name="play-circle" size={56} color="rgba(255,255,255,0.92)" />
                  <Text style={styles.playText}>{t("creationExtras.playTrailer")}</Text>
                </View>
              </Pressable>
            )}
          </View>
        ) : (
          <Pressable style={styles.linkBtn} onPress={() => Linking.openURL(x.videoUrl!)}>
            <Ionicons name="play-circle-outline" size={18} color={colors.text} />
            <Text style={styles.linkBtnText}>{t("creationExtras.watchTrailer", { site: linkLabel(x.videoUrl) })}</Text>
          </Pressable>
        )
      ) : null}

      {x.gallery.length ? (
        <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gallery}>
          {x.gallery.map((u, i) => (
            <Pressable
              key={u}
              onPress={() => setViewing(u)}
              accessibilityLabel={t("common.a11y.imageOption", { n: i + 1 })}
            >
              <Image source={u} style={styles.shot} contentFit="cover" cachePolicy="memory-disk" />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {x.links.length ? (
        <View style={styles.links}>
          {x.links.map((l) => (
            <Pressable key={l.url} style={styles.chip} onPress={() => Linking.openURL(l.url)}>
              <Ionicons name="link-outline" size={14} color={colors.text} />
              <Text style={styles.chipText}>{l.label || linkLabel(l.url)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {x.credits.length ? (
        <View style={styles.credits}>
          <Text style={styles.label}>{t("creationExtras.crew")}</Text>
          {x.credits.map((c, i) => (
            <View key={`${c.name}-${i}`} style={styles.creditRow}>
              <Text style={styles.creditName}>{c.name}</Text>
              {c.role ? <Text style={styles.creditRole}>{c.role}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable
          style={styles.viewer}
          onPress={() => setViewing(null)}
          accessibilityLabel={t("common.close")}
          feedback={false}
        >
          {viewing ? <Image source={viewing} style={styles.full} contentFit="contain" /> : null}
          <Ionicons name="close" size={28} color="#fff" style={styles.close} />
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 14 },
  video: { borderRadius: 12, overflow: "hidden", backgroundColor: "#000" },
  playShade: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  playText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  linkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  linkBtnText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  gallery: { gap: 10 },
  shot: { width: 220, height: 140, borderRadius: 10, backgroundColor: colors.surface },
  links: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  credits: { gap: 6, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: "700", marginBottom: 2 },
  creditRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  creditName: { color: colors.text, fontSize: 14, fontWeight: "700", flexShrink: 1 },
  creditRole: { color: colors.textMuted, fontSize: 13 },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" },
  full: { width: "100%", height: "80%" },
  close: { position: "absolute", top: 60, right: 20 },
});
