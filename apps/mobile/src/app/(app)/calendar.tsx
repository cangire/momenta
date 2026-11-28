import Ionicons from "@expo/vector-icons/Ionicons";
import { MEDIA_TYPE_LABELS_TR, libraryStatusLabel } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { dayTitle, getMyCalendar, refreshRecentAdds, type CalendarEvent } from "@/lib/calendar";
import { useAuth } from "@/providers/auth-provider";

const KIND_ICON: Record<CalendarEvent["kind"], keyof typeof Ionicons.glyphMap> = {
  release: "rocket-outline",
  episode: "play-circle-outline",
  season: "sparkles",
};

/**
 * Takvim: kütüphanendeki film, dizi, anime ve oyunların yaklaşan tarihleri.
 * Kesin tarihi olmayanlar (yalnızca yıl) en altta ayrı gösterilir.
 */
export default function CalendarScreen() {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [error, setError] = useState(false);
  const { session } = useAuth();
  const userId = session?.user.id;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMyCalendar()
        .then((e) => !cancelled && setEvents(e))
        .catch(() => !cancelled && setError(true));
      // Yeni eklenenler henüz taranmadıysa tarihlerini hesaplat, sonra takvimi yeniden çek.
      if (userId) {
        refreshRecentAdds(userId)
          .then((n) => (n > 0 && !cancelled ? getMyCalendar() : null))
          .then((e) => e && !cancelled && setEvents(e))
          .catch(() => {});
      }
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const exact = (events ?? []).filter((e) => !e.approximate);
  const approx = (events ?? []).filter((e) => e.approximate);
  const sections: { title: string; data: CalendarEvent[] }[] = [];
  for (const e of exact) {
    const title = dayTitle(e.date);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(e);
    else sections.push({ title, data: [e] });
  }
  if (approx.length) sections.push({ title: "Kesin tarihi belli olmayanlar", data: approx });

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <SectionList
        sections={sections}
        keyExtractor={(e) => `${e.mediaId}-${e.kind}-${e.date}`}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View>
            <Text style={styles.lead}>
              Kütüphanendeki izleyeceğin ve izlediğin dizilerin, filmlerin ve oyunların yaklaşan tarihleri. Günü gelince
              bildirim gönderiyoruz.
            </Text>
            <Link href="/upcoming" asChild>
              <Pressable style={styles.discover} hitSlop={6}>
                <Ionicons name="rocket-outline" size={16} color={colors.accent} />
                <Text style={styles.discoverText}>Yakında gelecekleri keşfet</Text>
              </Pressable>
            </Link>
          </View>
        }
        ListEmptyComponent={
          events === null && !error ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>
              {error
                ? "Takvim yüklenemedi."
                : "Yaklaşan bir tarih yok. İzleyeceğin filmleri, takip ettiğin dizileri ve beklediğin oyunları kütüphanene ekledikçe burada görünür."}
            </Text>
          )
        }
        renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.mediaId } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <View style={styles.row}>
                {item.posterUrl ? (
                  <Image source={item.posterUrl} style={styles.poster} contentFit="cover" />
                ) : (
                  <FallbackCover title={item.title} type={item.type} width={44} height={66} radius={6} />
                )}
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <View style={styles.labelRow}>
                    <Ionicons name={KIND_ICON[item.kind]} size={14} color={colors.accent} />
                    <Text style={styles.label}>{item.label}</Text>
                  </View>
                  <Text style={styles.meta}>
                    {MEDIA_TYPE_LABELS_TR[item.type]} · {libraryStatusLabel(item.type, item.status)}
                  </Text>
                </View>
              </View>
            </Pressable>
          </Link>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  discover: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, marginBottom: 4 },
  discoverText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  container: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20, paddingTop: 100, paddingBottom: 40 },
  lead: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 4 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
  day: { color: colors.text, fontSize: 17, fontWeight: "800", marginTop: 20, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  poster: { width: 44, height: 66, borderRadius: 6, backgroundColor: colors.surface },
  flex: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  label: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
});
