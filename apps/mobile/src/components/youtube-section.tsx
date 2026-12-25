import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaDetail, YoutubeVideo } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { formatDate, formatNumber, t } from "@/lib/i18n";

const openVideo = (v: YoutubeVideo) => WebBrowser.openBrowserAsync(`https://www.youtube.com/watch?v=${v.id}`);

/**
 * YouTube kanalı / serisi: "YouTube'da aç", kanalda son videolar ve seriler, seride sıralı videolar.
 * Videolar takip edilmez; yalnızca göz atmak ve YouTube'da açmak için.
 */
export function YoutubeSection({ detail }: { detail: MediaDetail }) {
  const y = detail.youtube;
  if (!y) return null;
  const channel = y.kind === "channel";

  return (
    <View style={styles.box}>
      {y.url ? (
        <Pressable
          onPress={() => WebBrowser.openBrowserAsync(y.url!)}
          style={({ pressed }) => [styles.open, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="logo-youtube" size={18} color="#fff" />
          <Text style={styles.openText}>{t("youtube.open")}</Text>
        </Pressable>
      ) : null}

      {!channel && y.channelTitle ? (
        y.channelMediaId ? (
          <Link href={{ pathname: "/media/[id]", params: { id: y.channelMediaId } }} asChild>
            <Pressable hitSlop={4}>
              <Text style={styles.muted}>
                {t("youtube.channel")}: <Text style={styles.link}>{y.channelTitle}</Text>
              </Text>
            </Pressable>
          </Link>
        ) : (
          <Text style={styles.muted}>
            {t("youtube.channel")}: {y.channelTitle}
          </Text>
        )
      ) : null}

      {y.videos.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>{channel ? t("youtube.recentVideos") : t("youtube.seriesVideos")}</Text>
          {channel ? (
            <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              {y.videos.map((v) => (
                <Pressable key={v.id} onPress={() => openVideo(v)} style={styles.card}>
                  <Image source={v.thumbUrl} style={styles.thumb} contentFit="cover" />
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {v.title}
                  </Text>
                  {v.date ? (
                    <Text style={styles.date}>{formatDate(new Date(v.date), { day: "numeric", month: "short" })}</Text>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.list}>
              {y.videos.map((v) => (
                <Pressable key={v.id} onPress={() => openVideo(v)} style={styles.item} hitSlop={2}>
                  <Text style={styles.position}>{v.position ?? ""}</Text>
                  <Image source={v.thumbUrl} style={styles.smallThumb} contentFit="cover" />
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {v.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </>
      ) : null}

      {channel && y.playlists.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>{t("youtube.series")}</Text>
          <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {y.playlists.map((p) => (
              <Link key={p.id} href={{ pathname: "/media/[id]", params: { id: p.id } }} asChild>
                <Pressable>
                  <View style={styles.card}>
                    <Image source={p.thumbUrl} style={styles.thumb} contentFit="cover" />
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {p.title}
                    </Text>
                    {p.count ? (
                      <Text style={styles.date}>{t("youtube.videos", { count: formatNumber(p.count) })}</Text>
                    ) : null}
                  </View>
                </Pressable>
              </Link>
            ))}
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginHorizontal: 20, marginTop: 16, gap: 10 },
  open: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#DC2626",
    borderRadius: 12,
    paddingVertical: 11,
  },
  openText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  muted: { color: colors.textMuted, fontSize: 13 },
  link: { color: colors.accent, fontWeight: "700" },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "800", marginTop: 8 },
  row: { gap: 12 },
  card: { width: 180, gap: 4 },
  thumb: { width: 180, height: 101, borderRadius: 10, backgroundColor: colors.surface },
  cardTitle: { color: colors.text, fontSize: 13, fontWeight: "600", lineHeight: 17 },
  date: { color: colors.textMuted, fontSize: 12 },
  list: { gap: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 10 },
  position: { width: 24, color: colors.textMuted, fontSize: 12, textAlign: "right" },
  smallThumb: { width: 96, height: 54, borderRadius: 8, backgroundColor: colors.surface },
  itemTitle: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 17 },
});
