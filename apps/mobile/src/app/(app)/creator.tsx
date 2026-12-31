import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/form";
import { KIND_ICON } from "@/components/community-tile";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { AiReportButton } from "@/components/ai-report-button";
import { creatorInsights, getCreatorStats, type CreationStats, type InsightsResult } from "@/lib/creator";
import { formatDate, formatNumber, t, type TKey } from "@/lib/i18n";
import { creationKindLabels } from "@/lib/labels";

const n = (x: number) => formatNumber(x);
const dateTr = (iso: string) => formatDate(iso, { day: "numeric", month: "long" });

const PROMO_LABEL: Record<string, TKey> = {
  pending: "creator.promoPending",
  unpaid: "creator.promoUnpaid",
  rejected: "creator.promoRejected",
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
  if (data === null) return <Text style={styles.empty}>{t("creator.loadFailed")}</Text>;

  const sum = (f: (w: CreationStats) => number) => data.works.reduce((a, w) => a + f(w), 0);
  const totals: [string, number, keyof typeof Ionicons.glyphMap][] = [
    [t("creator.followers"), data.followers, "people"],
    [t("creator.views"), sum((w) => w.views), "eye"],
    [t("creator.last7"), sum((w) => w.views7d), "trending-up"],
    [t("creator.likes"), sum((w) => w.likes), "heart"],
    [t("creator.comments"), sum((w) => w.comments + w.critiques), "chatbox-ellipses"],
    [t("creator.inLibrary"), sum((w) => w.inLibrary), "bookmark"],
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
        <Text style={styles.note}>{t("creator.note")}</Text>
        {data.works.length ? <AiInsights /> : null}

        <Text style={styles.section}>
          {t("creator.works")} {data.works.length ? `(${data.works.length})` : ""}
        </Text>
        {data.works.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>{t("creator.empty")}</Text>
            <Button title={t("creator.share")} onPress={() => router.push("/creation-new")} />
          </View>
        ) : (
          data.works.map((w) => <WorkCard key={w.creationId} w={w} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const SENTIMENT_LABEL = {
  positive: "creator.aiPositive",
  mixed: "creator.aiMixed",
  negative: "creator.aiNegative",
  none: "creator.aiNone",
} as const;

/** Yapay zekâ: sayılardan haftalık özet, "ne paylaşmalı" önerileri ve yorumların duygu özeti (düğmeyle istenir). */
function AiInsights() {
  const [res, setRes] = useState<InsightsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setRes(await creatorInsights(t("creator.aiFailed")));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("creator.aiFailed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.ai}>
      {res ? (
        <>
          <Text style={styles.aiHead}>{t("creator.aiTitle")}</Text>
          <Text style={styles.aiBody}>{res.summary}</Text>
          {res.suggestions.length ? <Text style={styles.aiHead}>{t("creator.aiSuggest")}</Text> : null}
          {res.suggestions.map((x) => (
            <Text key={x} style={styles.aiBody}>
              • {x}
            </Text>
          ))}
          <Text style={styles.aiHead}>
            {t("creator.aiSentiment")} · {t(SENTIMENT_LABEL[res.sentiment])}
          </Text>
          {res.sentimentNote ? <Text style={styles.aiBody}>{res.sentimentNote}</Text> : null}
          <AiReportButton
            feature="creatorInsights"
            output={[res.summary, ...res.suggestions, res.sentimentNote].filter(Boolean).join("\n")}
          />
        </>
      ) : null}
      {error ? <Text style={styles.aiError}>{error}</Text> : null}
      <Button title={t("creator.aiButton")} variant="ghost" onPress={load} loading={loading} />
    </View>
  );
}

function WorkCard({ w }: { w: CreationStats }) {
  const promoRunning = w.promo?.status === "approved" && (!w.promo.endsAt || new Date(w.promo.endsAt) > new Date());
  const promoText = !w.promo
    ? null
    : promoRunning
      ? t("creator.promoRunning", {
          date: w.promo.endsAt ? dateTr(w.promo.endsAt) : "",
          views: n(w.promo.views),
          clicks: n(w.promo.clicks),
        })
      : w.promo.status === "approved"
        ? t("creator.promoLast", { views: n(w.promo.views), clicks: n(w.promo.clicks) })
        : PROMO_LABEL[w.promo.status]
          ? t(PROMO_LABEL[w.promo.status])
          : null;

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
                  {creationKindLabels()[w.kind]} · {dateTr(w.createdAt)}
                  {w.releaseDate ? t("creator.releaseOn", { date: dateTr(w.releaseDate) }) : ""}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
            <View style={styles.row}>
              <Metric
                icon="eye-outline"
                value={w.views}
                hint={w.views7d ? t("creator.thisWeek", { n: n(w.views7d) }) : undefined}
              />
              <Metric icon="heart-outline" value={w.likes} />
              <Metric icon="chatbox-ellipses-outline" value={w.comments} />
              <Metric icon="construct-outline" value={w.critiques} hint={t("creator.critiques")} />
              <Metric icon="bookmark-outline" value={w.inLibrary} hint={t("creator.library")} />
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
  ai: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  aiHead: { color: colors.accent, fontSize: 13, fontWeight: "800", marginTop: 4 },
  aiBody: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  aiError: { color: colors.textMuted, fontSize: 13 },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 12 },
  spinner: { marginTop: 140 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 140 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: { width: "31%", flexGrow: 1, padding: 12, borderRadius: 12, backgroundColor: colors.surface, gap: 2 },
  statValue: { color: colors.text, fontSize: 20, fontFamily: fonts.display, marginTop: 4 },
  statLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  section: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 10 },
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
  metricHint: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  promo: { flexDirection: "row", alignItems: "center", gap: 6 },
  promoText: { color: colors.textSoft, fontSize: 12, flex: 1 },
});
