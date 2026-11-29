import Ionicons from "@expo/vector-icons/Ionicons";
import { CREATION_KIND_LABELS_TR } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/form";
import { KIND_ICON } from "@/components/community-tile";
import { colors } from "@/constants/colors";
import { getCreatorStats, type CreationStats } from "@/lib/creator";

const n = (x: number) => x.toLocaleString("tr-TR");
const dateTr = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });

const PROMO_LABEL: Record<string, string> = {
  pending: "Öne çıkarma inceleniyor",
  unpaid: "Öne çıkarma onaylandı · ödeme bekliyor",
  rejected: "Öne çıkarma onaylanmadı",
};

/**
 * Üretici paneli: bütün eserlerin tek ekranda; görüntülenme (son 7 gün), beğeni, yorum / eleştiri, kütüphanesine
 * ekleyen ve öne çıkarma sonuçları. Üstte toplamlar ve takipçi sayısı.
 */
export default function CreatorScreen() {
  const [data, setData] = useState<{ followers: number; works: CreationStats[] } | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getCreatorStats()
        .then((d) => active && setData(d))
        .catch(() => active && setData(null));
      return () => {
        active = false;
      };
    }, []),
  );

  if (data === undefined) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  if (data === null) return <Text style={styles.empty}>Panel yüklenemedi, tekrar dene.</Text>;

  const sum = (f: (w: CreationStats) => number) => data.works.reduce((a, w) => a + f(w), 0);
  const totals: [string, number, keyof typeof Ionicons.glyphMap][] = [
    ["Takipçi", data.followers, "people"],
    ["Görüntülenme", sum((w) => w.views), "eye"],
    ["Son 7 gün", sum((w) => w.views7d), "trending-up"],
    ["Beğeni", sum((w) => w.likes), "heart"],
    ["Yorum", sum((w) => w.comments + w.critiques), "chatbox-ellipses"],
    ["Kütüphanede", sum((w) => w.inLibrary), "bookmark"],
  ];

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.grid}>
          {totals.map(([label, value, icon]) => (
            <View key={label} style={styles.stat}>
              <Ionicons name={icon} size={16} color={colors.accent} />
              <Text style={styles.statValue}>{n(value)}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.note}>
          Yeni bir eser paylaştığında takipçilerine bildirim gider. Görüntülenme kişi başı günde bir sayılır.
        </Text>

        <Text style={styles.section}>Eserlerin {data.works.length ? `(${data.works.length})` : ""}</Text>
        {data.works.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Henüz eser paylaşmadın.</Text>
            <Button title="Eser paylaş" onPress={() => router.push("/creation-new")} />
          </View>
        ) : (
          data.works.map((w) => <WorkCard key={w.creationId} w={w} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function WorkCard({ w }: { w: CreationStats }) {
  const promoRunning = w.promo?.status === "approved" && (!w.promo.endsAt || new Date(w.promo.endsAt) > new Date());
  const promoText = !w.promo
    ? null
    : promoRunning
      ? `Öne çıkarılıyor (${w.promo.endsAt ? dateTr(w.promo.endsAt) : ""}): ${n(w.promo.views)} gösterim · ${n(w.promo.clicks)} tıklama`
      : w.promo.status === "approved"
        ? `Son öne çıkarma: ${n(w.promo.views)} gösterim · ${n(w.promo.clicks)} tıklama`
        : (PROMO_LABEL[w.promo.status] ?? null);

  return (
    <View style={styles.cardWrap}>
      <Link href={{ pathname: "/creation/[id]", params: { id: w.creationId } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <View style={styles.card}>
            <View style={styles.cardHead}>
              {w.coverUrl ? (
                <Image source={w.coverUrl} style={styles.cover} contentFit="cover" />
              ) : (
                <View style={[styles.cover, styles.coverEmpty]}>
                  <Ionicons name={KIND_ICON[w.kind]} size={22} color={colors.accent} />
                </View>
              )}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>
                  {w.title}
                </Text>
                <Text style={styles.meta}>
                  {CREATION_KIND_LABELS_TR[w.kind]} · {dateTr(w.createdAt)}
                  {w.releaseDate ? ` · çıkış ${dateTr(w.releaseDate)}` : ""}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
            <View style={styles.row}>
              <Metric icon="eye-outline" value={w.views} hint={w.views7d ? `+${n(w.views7d)} bu hafta` : undefined} />
              <Metric icon="heart-outline" value={w.likes} />
              <Metric icon="chatbox-ellipses-outline" value={w.comments} />
              <Metric icon="construct-outline" value={w.critiques} hint="eleştiri" />
              <Metric icon="bookmark-outline" value={w.inLibrary} hint="kütüphane" />
            </View>
            {promoText ? (
              <View style={styles.promo}>
                <Ionicons name="megaphone-outline" size={13} color={colors.accent} />
                <Text style={styles.promoText}>{promoText}</Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

function Metric({ icon, value, hint }: { icon: keyof typeof Ionicons.glyphMap; value: number; hint?: string }) {
  return (
    <View style={styles.metric}>
      <View style={styles.metricTop}>
        <Ionicons name={icon} size={14} color={colors.textMuted} />
        <Text style={styles.metricValue}>{n(value)}</Text>
      </View>
      {hint ? <Text style={styles.metricHint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 40, gap: 12 },
  spinner: { marginTop: 140 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 140 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: { width: "31%", flexGrow: 1, padding: 12, borderRadius: 12, backgroundColor: colors.surface, gap: 2 },
  statValue: { color: colors.text, fontSize: 20, fontWeight: "800", marginTop: 4 },
  statLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "600" },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  section: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 10 },
  emptyBox: { gap: 12, padding: 16, borderRadius: 12, backgroundColor: colors.surface },
  emptyText: { color: colors.textSoft, fontSize: 14 },
  cardWrap: { width: "100%" },
  card: { gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  cover: { width: 52, height: 52, borderRadius: 10, backgroundColor: colors.surface },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  metric: { alignItems: "flex-start" },
  metricTop: { flexDirection: "row", alignItems: "center", gap: 4 },
  metricValue: { color: colors.text, fontSize: 14, fontWeight: "700" },
  metricHint: { color: colors.textMuted, fontSize: 10, marginTop: 1 },
  promo: { flexDirection: "row", alignItems: "center", gap: 6 },
  promoText: { color: colors.textSoft, fontSize: 12, flex: 1 },
});
