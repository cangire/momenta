import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { FallbackCover } from "@/components/fallback-cover";
import { Pressable } from "@/components/pressable";
import { PosterImage } from "@/components/poster-image";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { dayTitle } from "@/lib/calendar";
import { useHiddenTypes } from "@/lib/content-types";
import {
  getDayReleases,
  inMyLibrary,
  pickReleases,
  RELEASE_TYPES,
  releaseLabel,
  type DayRelease,
  type DayReleases,
  type ReleaseType,
} from "@/lib/day-releases";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { saveLibraryEntry } from "@/lib/library";
import { logError, showError } from "@/lib/report-error";

const FIRST = 5;

interface Loaded {
  date: string;
  /** null: yüklenemedi. */
  data: DayReleases | null;
  mine: Set<string>;
}

/**
 * Takvimde seçili günün altında "Bugün gelenler": kütüphanende olmasa da o gün gelen bilinen filmler, diziler, animeler
 * ve oyunlar. "+" listene ekler. Gün boş kalırsa önceki günlerde çıkanlar da gösterilir.
 */
export function DayReleaseList({
  date,
  today,
  userId,
  shown,
}: {
  date: string;
  today: string;
  userId: string;
  /** Günün kendi listesinde zaten duranlar burada tekrarlanmaz. */
  shown: string[];
}) {
  const hidden = useHiddenTypes();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  // Gün değişince seçili tür kalır: yalnızca oyunlara bakan her günde oyunları görür.
  const [type, setType] = useState<ReleaseType | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await getDayReleases(date);
      const ids = [...data.day, ...data.week].map((r) => r.id);
      // Kütüphane okunamazsa liste yine görünsün.
      const mine = await inMyLibrary(userId, ids).catch(() => new Set<string>());
      if (!cancelled) setLoaded({ date, data, mine });
    })().catch((e) => {
      logError(e, "calendar.dayReleases");
      if (!cancelled) setLoaded({ date, data: null, mine: new Set() });
    });
    return () => {
      cancelled = true;
    };
  }, [date, userId]);

  async function add(r: DayRelease) {
    setBusy(r.id);
    try {
      await saveLibraryEntry(userId, r.id, { status: "planned", rating: null });
      setAdded((prev) => new Set(prev).add(r.id));
    } catch (e) {
      showError(e, "calendar.addRelease");
    } finally {
      setBusy(null);
    }
  }

  const types = RELEASE_TYPES.filter((x) => !hidden.has(x));
  const active = type && types.includes(type) ? type : null;
  const chips =
    types.length > 1 ? (
      <View style={styles.chips}>
        {[null, ...types].map((x) => (
          <Pressable
            key={x ?? "all"}
            onPress={() => setType(x)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ selected: active === x }}
            style={[styles.chip, active === x && styles.chipOn]}
          >
            <Text style={[styles.chipText, active === x && styles.chipTextOn]}>
              {x ? mediaTypeLabels()[x] : t("calendar.allTypes")}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null;

  const dayHeading = t(
    date === today ? "calendar.outToday" : date > today ? "calendar.outLater" : "calendar.outThatDay",
  );
  if (loaded?.date !== date) {
    return (
      <View style={styles.section}>
        <Text style={styles.heading}>{dayHeading}</Text>
        {chips}
        <ActivityIndicator color={colors.accent} style={styles.spinner} />
      </View>
    );
  }
  const { day, week } = pickReleases(
    loaded.data ?? { day: [], week: [] },
    active,
    (r) => hidden.has(r.type) || shown.includes(r.id),
  );
  const open = openDate === date;
  const count = (l: DayRelease[]) => (open ? l : l.slice(0, FIRST));

  const row = (r: DayRelease, showDate: boolean) => {
    const has = loaded.mine.has(r.id) || added.has(r.id);
    return (
      <View key={r.id} style={styles.row}>
        <Link href={{ pathname: "/media/[id]", params: { id: r.id } }} asChild>
          <Pressable style={styles.info}>
            <View style={styles.infoRow}>
              {r.posterUrl ? (
                <PosterImage
                  source={r.posterUrl}
                  title={r.title}
                  type={r.type}
                  style={styles.poster}
                  contentFit="cover"
                />
              ) : (
                <FallbackCover title={r.title} type={r.type} width={44} height={66} radius={6} />
              )}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>
                  {r.title}
                </Text>
                <Text style={styles.label}>
                  {releaseLabel(r, today)}
                  {showDate ? ` · ${dayTitle(r.date)}` : ""}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {r.detail ?? mediaTypeLabels()[r.type]}
                </Text>
              </View>
            </View>
          </Pressable>
        </Link>
        <Pressable
          onPress={() => add(r)}
          disabled={has || busy !== null}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`${r.title}: ${t(has ? "calendar.added" : "calendar.addToList")}`}
          accessibilityState={{ disabled: has || busy !== null, busy: busy === r.id }}
          style={styles.add}
        >
          {busy === r.id ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Ionicons
              name={has ? "checkmark-circle" : "add-circle-outline"}
              size={28}
              color={has ? colors.textMuted : colors.accent}
            />
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <>
      {day.length || !week.length ? (
        <View style={styles.section}>
          <Text style={styles.heading}>{dayHeading}</Text>
          {chips}
          {day.length ? (
            count(day).map((r) => row(r, false))
          ) : (
            <Text style={styles.muted}>{t(loaded.data ? "calendar.outNothing" : "calendar.outFailed")}</Text>
          )}
        </View>
      ) : null}
      {week.length ? (
        <View style={styles.section}>
          <Text style={styles.heading}>{t(date === today ? "calendar.outLast7" : "calendar.outWeekBefore")}</Text>
          {day.length ? null : chips}
          {count(week).map((r) => row(r, true))}
        </View>
      ) : null}
      {!open && (day.length > FIRST || week.length > FIRST) ? (
        <Pressable onPress={() => setOpenDate(date)} hitSlop={8} accessibilityRole="button" style={styles.more}>
          <Text style={styles.moreText}>{t("calendar.showMore")}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 22, gap: 2 },
  heading: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 6 },
  spinner: { alignSelf: "flex-start", marginVertical: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  info: { flex: 1 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  poster: { width: 44, height: 66, borderRadius: 6, backgroundColor: colors.surface },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  label: { color: colors.accent, fontSize: 13, fontWeight: "700", marginTop: 3 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
  add: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  more: { marginTop: 8, alignSelf: "flex-start" },
  moreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  chipOn: { borderColor: colors.accent },
  chipText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.accent },
  muted: { color: colors.textMuted, fontSize: 14 },
});
