import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { FallbackCover } from "@/components/fallback-cover";
import { useMediaMenu } from "@/components/media-menu";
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
  savedRange,
  saveRange,
  type DayRelease,
  type DayReleases,
  type ReleaseRange,
  type ReleaseType,
} from "@/lib/day-releases";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { saveLibraryEntry } from "@/lib/library";
import { useNotSuggested } from "@/lib/not-suggested";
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
  const unwanted = useNotSuggested();
  const media = useMediaMenu(undefined, { suggested: true });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  // Gün değişince seçili tür kalır: yalnızca oyunlara bakan her günde oyunları görür.
  const [type, setType] = useState<ReleaseType | null>(null);
  // Kullanıcı seçmediyse gün; gün boşsa hafta.
  const [range, setRange] = useState<ReleaseRange | null>(null);

  useEffect(() => {
    let cancelled = false;
    savedRange()
      .then((r) => !cancelled && r && setRange((now) => now ?? r))
      .catch((e) => logError(e, "calendar.releaseRange"));
    return () => {
      cancelled = true;
    };
  }, []);

  function chooseRange(r: ReleaseRange) {
    setRange(r);
    saveRange(r).catch((e) => logError(e, "calendar.releaseRange"));
  }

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
  const ready = loaded?.date === date ? loaded : null;
  const pick = (r: ReleaseRange) =>
    pickReleases(
      ready?.data ?? { day: [], week: [] },
      r,
      active,
      (x) => hidden.has(x.type) || unwanted.has(x.id) || shown.includes(x.id),
    );
  // Gelecek günde önceki günlerin yeri yok: seçim gösterilmez.
  const future = date > today;
  const shownRange: ReleaseRange = future
    ? "day"
    : (range ?? (ready && !pick("day").length && pick("week").length ? "week" : "day"));
  const tab = (r: ReleaseRange, label: string) => (
    <Pressable
      onPress={() => chooseRange(r)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: shownRange === r }}
    >
      <Text style={[styles.heading, shownRange !== r && styles.headingOff]}>{label}</Text>
    </Pressable>
  );
  const header = (
    <>
      {future ? (
        <Text style={styles.heading}>{dayHeading}</Text>
      ) : (
        <View style={styles.tabs}>
          {tab("day", dayHeading)}
          {tab("week", t(date === today ? "calendar.outLast7" : "calendar.outWeekBefore"))}
        </View>
      )}
      {chips}
    </>
  );
  if (!ready) {
    return (
      <View style={styles.section}>
        {header}
        <ActivityIndicator color={colors.accent} style={styles.spinner} />
      </View>
    );
  }
  const list = pick(shownRange);
  const open = openDate === date;

  const row = (r: DayRelease, showDate: boolean) => {
    const has = ready.mine.has(r.id) || added.has(r.id);
    return (
      <View key={r.id} style={styles.row}>
        <Link href={{ pathname: "/media/[id]", params: { id: r.id } }} asChild>
          <Pressable
            style={styles.info}
            onLongPress={() =>
              media.open({
                id: r.id,
                type: r.type,
                title: r.title,
                // Takvimde yalnızca kanallar var; durumları "Takip ediyorum" gibi yazılsın.
                ytKind: r.type === "youtube" ? "channel" : null,
              })
            }
            delayLongPress={350}
          >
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
    <View style={styles.section}>
      {header}
      {list.length ? (
        (open ? list : list.slice(0, FIRST)).map((r) => row(r, shownRange === "week"))
      ) : (
        <Text style={styles.muted}>{t(ready.data ? "calendar.outNothing" : "calendar.outFailed")}</Text>
      )}
      {!open && list.length > FIRST ? (
        <Pressable onPress={() => setOpenDate(date)} hitSlop={8} accessibilityRole="button" style={styles.more}>
          <Text style={styles.moreText}>{t("calendar.showMore")}</Text>
        </Pressable>
      ) : null}
      {media.menu}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 22, gap: 2 },
  heading: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 6 },
  tabs: { flexDirection: "row", flexWrap: "wrap", columnGap: 18 },
  headingOff: { color: colors.textMuted },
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
