import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { useOpenTime } from "@/lib/open-time";
import { logError } from "@/lib/report-error";
import { ConcertSheet } from "@/components/concert-sheet";
import { PersonAvatar } from "@/components/people-row";
import { DayReleaseList } from "@/components/day-releases";
import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import {
  dayTitle,
  shortDate,
  upcomingEvents,
  getMyCalendar,
  posterRank,
  refreshRecentAdds,
  type Cadence,
  type CalendarEvent,
} from "@/lib/calendar";
import { type Concert, listConcerts } from "@/lib/concerts";
import { getMyGroupEvents, type MyGroupEvent } from "@/lib/group-events";
import { removeLibraryEntry } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel, mediaTypeLabels } from "@/lib/labels";
import { formatTime, t } from "@/lib/i18n";
import { isoDay as iso, localDayOf, monthGrid, monthName, weekdayNames } from "@/lib/month-grid";

const KIND_ICON: Record<CalendarEvent["kind"], keyof typeof Ionicons.glyphMap> =
  {
    release: "rocket-outline",
    episode: "play-circle-outline",
    season: "sparkles",
  };

function todayIso() {
  return localDayOf(new Date());
}

/** Alt bölümlerde ilk gösterilen satır sayısı. */
const SHORT = 4;

/**
 * Takvim: kütüphanendeki film, dizi, anime ve oyunların yaklaşan tarihleri, ay görünümünde.
 * Olay olan günlerde içeriğin posteri; güne dokununca o günün listesi. Kesin tarihi olmayanlar en altta.
 */
export default function CalendarScreen() {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  useOpenTime("calendar", events !== null);
  const [error, setError] = useState(false);
  const { session } = useAuth();
  const userId = session?.user.id;
  const { width } = useWindowDimensions();
  const today = todayIso();
  const [cursor, setCursor] = useState(() => ({
    y: new Date().getFullYear(),
    m: new Date().getMonth(),
  }));
  const [selected, setSelected] = useState<string | null>(null);
  const [groupEvents, setGroupEvents] = useState<MyGroupEvent[]>([]);
  // Uzun bölümler kısa başlar, düğmeyle açılır.
  const [moreNext, setMoreNext] = useState(false);
  const [moreApprox, setMoreApprox] = useState(false);

  const [concerts, setConcerts] = useState<Concert[]>([]);
  /** Açık konser penceresi: yeni kayıt ya da düzenlenen. */
  const [concertOpen, setConcertOpen] = useState<"new" | Concert | null>(null);
  const loadConcerts = useCallback(() => {
    if (!userId) return;
    listConcerts(userId)
      .then(setConcerts)
      .catch((e) => logError(e, "calendar.concerts"));
  }, [userId]);

  useFocusEffect(loadConcerts);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMyCalendar()
        .then((e) => !cancelled && setEvents(e))
        .catch(() => !cancelled && setError(true));
      // Grupların izleme planları ve sesli toplantıları.
      getMyGroupEvents()
        .then((g) => !cancelled && setGroupEvents(g))
        .catch((e) => logError(e, "calendar.load"));
      // Yeni eklenenler henüz taranmadıysa tarihlerini hesaplat, sonra takvimi yeniden çek.
      if (userId) {
        refreshRecentAdds(userId)
          .then((n) => (n > 0 && !cancelled ? getMyCalendar() : null))
          .then((e) => e && !cancelled && setEvents(e))
          .catch((e) => logError(e, "calendar.load"));
      }
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const exact = (events ?? []).filter((e) => !e.approximate);
  const approx = (events ?? []).filter((e) => e.approximate);
  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of exact) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  // Bir günde birden çok olay varsa posteri görünen: film > aylık > haftalık > günlük dizi.
  const cadenceOf = new Map<string, Cadence>();
  for (const e of exact) if (e.cadence) cadenceOf.set(e.mediaId, e.cadence);
  for (const list of byDay.values())
    list.sort((a, b) => posterRank(a, cadenceOf) - posterRank(b, cadenceOf));

  const groupByDay = new Map<string, MyGroupEvent[]>();
  for (const g of groupEvents) {
    const d = localDayOf(g.startsAt);
    groupByDay.set(d, [...(groupByDay.get(d) ?? []), g]);
  }

  const concertByDay = new Map<string, Concert[]>();
  for (const c of concerts) concertByDay.set(c.day, [...(concertByDay.get(c.day) ?? []), c]);

  // Seçili gün yoksa: bugün olay varsa bugün, yoksa ilk yaklaşan olay günü.
  const firstUpcoming = exact.find((e) => e.date >= today)?.date ?? null;
  const day = selected ?? (byDay.has(today) ? today : (firstUpcoming ?? today));
  const dayEvents = byDay.get(day) ?? [];
  const dayGroup = groupByDay.get(day) ?? [];
  const dayConcerts = concertByDay.get(day) ?? [];
  const nextConcerts = concerts.filter((c) => c.day > day && c.day >= today).slice(0, 5);
  const nextGroup = groupEvents
    .filter((g) => localDayOf(g.startsAt) > day)
    .slice(0, 5);
  const next = upcomingEvents(exact, day);

  const cell = Math.floor((width - 40 - 6 * 4) / 7);
  const grid = monthGrid(cursor.y, cursor.m);

  function shift(delta: number) {
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  /** Film sayfasına gitmeden: listeden çıkar (takvimden de kalkar). */
  function removeFromList(e: CalendarEvent) {
    if (!userId) return;
    const listName = libraryStatusLabel(e.type, e.status);
    Alert.alert(e.title, t("calendar.removeConfirm", { list: listName }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("calendar.remove"),
        style: "destructive",
        onPress: async () => {
          const before = events;
          setEvents((prev) =>
            (prev ?? []).filter((x) => x.mediaId !== e.mediaId),
          );
          try {
            await removeLibraryEntry(userId, e.mediaId);
          } catch {
            setEvents(before);
            Alert.alert(t("calendar.removeFailed"), t("calendar.tryAgain"));
          }
        },
      },
    ]);
  }

  function goToday() {
    const now = new Date();
    setCursor({ y: now.getFullYear(), m: now.getMonth() });
    setSelected(today);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Ay başlığı ve gezinme */}
        <View style={styles.monthBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.a11y.previous")}
            onPress={() => shift(-1)}
            hitSlop={10}
            style={styles.nav}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.month}>
            {monthName(cursor.m)} <Text style={styles.year}>{cursor.y}</Text>
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.a11y.next")}
            onPress={() => shift(1)}
            hitSlop={10}
            style={styles.nav}
          >
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.flex} />
          <Pressable onPress={goToday} style={styles.todayBtn} hitSlop={6}>
            <Text style={styles.todayText}>{t("calendar.today")}</Text>
          </Pressable>
        </View>

        <View style={styles.week}>
          {weekdayNames().map((w) => (
            <Text key={w} style={[styles.weekday, { width: cell }]}>
              {w}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {grid.map((week, wi) => (
            <View key={wi} style={styles.week}>
              {week.map((d, di) => {
                if (d === null)
                  return (
                    <View
                      key={di}
                      style={{ width: cell, height: cell * 1.3 }}
                    />
                  );
                const date = iso(cursor.y, cursor.m, d);
                const list = byDay.get(date) ?? [];
                // Makalelerin çoğunun kapağı yok: hücrede poster olmaz, gün listesinde görünür (nokta işareti).
                const top = list.find((e) => e.type !== "article");
                const meet = groupByDay.get(date)?.[0];
                const concert = concertByDay.has(date);
                const isToday = date === today;
                const isSel = date === day;
                const past = date < today;
                return (
                  <Pressable
                    key={di}
                    onPress={() => setSelected(date)}
                    style={[
                      styles.cell,
                      { width: cell, height: cell * 1.3 },
                      isToday && styles.cellToday,
                      isSel && styles.cellSelected,
                    ]}
                  >
                    {top?.posterUrl ? (
                      <PosterImage
                        source={top.posterUrl}
                        title={top.title}
                        type={top.type}
                        style={[
                          StyleSheet.absoluteFill,
                          past && styles.pastPoster,
                        ]}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                      />
                    ) : null}
                    {top ? <View style={styles.shade} /> : null}
                    <Text
                      style={[
                        styles.dayNum,
                        past && !top && styles.dayPast,
                        isToday && !top && styles.dayTodayText,
                        top && styles.dayOnPoster,
                      ]}
                    >
                      {d}
                    </Text>
                    {list.length > 0 && !top?.posterUrl ? <View style={styles.dot} /> : null}
                    {concert ? (
                      <View style={[styles.badge, styles.concertBadge]}>
                        <Ionicons name="ticket" size={10} color={colors.text} />
                      </View>
                    ) : null}
                    {meet ? (
                      <View style={[styles.badge, styles.meetBadge]}>
                        <Ionicons
                          name={meet.kind === "meeting" ? "mic" : "people"}
                          size={10}
                          color={colors.text}
                        />
                      </View>
                    ) : null}
                    {top && list.length > 1 ? (
                      <View style={styles.more}>
                        <Text style={styles.moreText}>+{list.length - 1}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        {events === null && !error ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : null}
        {error ? (
          <Text style={styles.empty}>{t("calendar.loadFailed")}</Text>
        ) : null}

        {/* Seçili gün */}
        {events !== null ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{dayTitle(day)}</Text>
            {dayConcerts.map((c) => (
              <ConcertRow key={c.id} c={c} onPress={() => setConcertOpen(c)} />
            ))}
            {dayGroup.map((g) => (
              <GroupEventRow key={g.id} g={g} />
            ))}
            {dayEvents.length ? (
              dayEvents.map((e) => (
                <EventRow
                  key={`${e.mediaId}-${e.kind}`}
                  e={e}
                  onRemove={removeFromList}
                />
              ))
            ) : dayGroup.length || dayConcerts.length ? null : (
              <Text style={styles.muted}>{t("calendar.nothingToday")}</Text>
            )}
          </View>
        ) : null}
        {events !== null && userId ? (
          <DayReleaseList date={day} today={today} userId={userId} shown={dayEvents.map((e) => e.mediaId)} />
        ) : null}

        {next.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("calendar.next")}</Text>
            {(moreNext ? next : next.slice(0, SHORT)).map((e) => (
              <EventRow
                key={`${e.mediaId}-${e.kind}-${e.date}`}
                e={e}
                showDate
                onRemove={removeFromList}
              />
            ))}
            {!moreNext && next.length > SHORT ? <MoreButton onPress={() => setMoreNext(true)} /> : null}
          </View>
        ) : null}

        {nextConcerts.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("concert.upcoming")}</Text>
            {nextConcerts.map((c) => (
              <ConcertRow key={c.id} c={c} showDate onPress={() => setConcertOpen(c)} />
            ))}
          </View>
        ) : null}

        {nextGroup.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("calendar.groupPlans")}</Text>
            {nextGroup.map((g) => (
              <GroupEventRow key={g.id} g={g} showDate />
            ))}
          </View>
        ) : null}

        {approx.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("calendar.tentative")}</Text>
            {(moreApprox ? approx : approx.slice(0, SHORT)).map((e) => (
              <EventRow
                key={`${e.mediaId}-${e.kind}-${e.date}`}
                e={e}
                onRemove={removeFromList}
              />
            ))}
            {!moreApprox && approx.length > SHORT ? <MoreButton onPress={() => setMoreApprox(true)} /> : null}
          </View>
        ) : null}

        {events !== null && exact.length === 0 && approx.length === 0 && concerts.length === 0 ? (
          <Text style={styles.empty}>{t("calendar.empty")}</Text>
        ) : null}

        <Pressable onPress={() => setConcertOpen("new")} style={styles.discover} hitSlop={6} accessibilityRole="button">
          <Ionicons name="ticket-outline" size={16} color={colors.accent} />
          <Text style={styles.discoverText}>{t("concert.addToCalendar")}</Text>
        </Pressable>
        <Link href="/upcoming" asChild>
          <Pressable style={styles.discover} hitSlop={6}>
            <Ionicons name="rocket-outline" size={16} color={colors.accent} />
            <Text style={styles.discoverText}>{t("calendar.discover")}</Text>
          </Pressable>
        </Link>
        <Text style={styles.lead}>{t("calendar.lead")}</Text>
      </ScrollView>
      {concertOpen ? (
        <ConcertSheet
          concert={concertOpen === "new" ? undefined : concertOpen}
          day={selected && selected >= today ? selected : undefined}
          onClose={(changed) => {
            setConcertOpen(null);
            if (changed) loadConcerts();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** Konser: sanatçı, yer; dokununca düzenleme penceresi. */
function ConcertRow({ c, showDate = false, onPress }: { c: Concert; showDate?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.6 }}>
      <View style={styles.row}>
        <PersonAvatar name={c.artist} photoUrl={c.photoUrl} size={44} />
        <View style={styles.flex}>
          <Text style={styles.title} numberOfLines={2}>
            {c.artist}
          </Text>
          <View style={styles.labelRow}>
            <Ionicons name="ticket-outline" size={14} color={colors.accent} />
            <Text style={styles.label}>
              {t("concert.label")}
              {showDate ? ` · ${dayTitle(c.day)}` : ""}
            </Text>
          </View>
          {c.venue ? (
            <Text style={styles.meta} numberOfLines={1}>
              {c.venue}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** Grup planı: "Toplantı · 21:00 · Kitap kulübü" + konu; dokununca grup sohbeti. */
function GroupEventRow({
  g,
  showDate = false,
}: {
  g: MyGroupEvent;
  showDate?: boolean;
}) {
  const time = formatTime(new Date(g.startsAt), {
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <Link href={{ pathname: "/group/[id]", params: { id: g.groupId } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={styles.row}>
          {g.media?.posterUrl ? (
            <PosterImage
              source={g.media.posterUrl}
              title={g.media.title}
              type={g.media.type ?? "movie"}
              style={styles.poster}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.poster, styles.meetIcon]}>
              <Ionicons
                name={g.kind === "meeting" ? "mic" : "people"}
                size={22}
                color={colors.accent}
              />
            </View>
          )}
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={2}>
              {g.title}
            </Text>
            <View style={styles.labelRow}>
              <Ionicons
                name={g.kind === "meeting" ? "mic-outline" : "people-outline"}
                size={14}
                color={colors.accent}
              />
              <Text style={styles.label}>
                {g.kind === "meeting"
                  ? t("calendar.meeting")
                  : t("calendar.watchParty")}{" "}
                · {showDate ? `${dayTitle(localDayOf(g.startsAt))} ` : ""}
                {time}
              </Text>
            </View>
            <Text style={styles.meta} numberOfLines={1}>
              {g.groupName}
              {g.media ? ` · ${g.media.title}` : ""}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

function MoreButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={styles.showMore}>
      <Text style={styles.showMoreText}>{t("calendar.showMore")}</Text>
    </Pressable>
  );
}

function EventRow({
  e,
  showDate = false,
  onRemove,
}: {
  e: CalendarEvent;
  showDate?: boolean;
  onRemove: (e: CalendarEvent) => void;
}) {
  const date = showDate ? shortDate(e.date) : null;
  return (
    <Link href={{ pathname: "/media/[id]", params: { id: e.mediaId } }} asChild>
      <Pressable
        style={({ pressed }) => pressed && { opacity: 0.6 }}
        // Satır tek öğe olarak okunur: içteki "Kaldır" düğmesi VoiceOver'da eylem olarak sunulur.
        accessibilityActions={[
          { name: "remove", label: t("calendar.removeFromList") },
        ]}
        onAccessibilityAction={(ev) =>
          ev.nativeEvent.actionName === "remove" && onRemove(e)
        }
      >
        <View style={styles.row}>
          {e.posterUrl ? (
            <PosterImage
              source={e.posterUrl}
              title={e.title}
              type={e.type}
              style={styles.poster}
              contentFit="cover"
            />
          ) : (
            <FallbackCover
              title={e.title}
              type={e.type}
              width={44}
              height={66}
              radius={6}
            />
          )}
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={2}>
              {e.title}
            </Text>
            <View style={styles.labelRow}>
              <Ionicons
                name={KIND_ICON[e.kind]}
                size={14}
                color={colors.accent}
              />
              <Text style={styles.label}>
                {e.label}
              </Text>
            </View>
            <Text style={styles.meta}>
              {mediaTypeLabels()[e.type]} ·{" "}
              {libraryStatusLabel(e.type, e.status)}
            </Text>
          </View>
          {date ? (
            <View style={styles.date}>
              <Text style={styles.dateDay}>{date.day}</Text>
              <Text style={styles.dateSub}>{date.sub}</Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => onRemove(e)}
            hitSlop={10}
            style={styles.remove}
            accessibilityLabel={t("calendar.removeFromList")}
          >
            <Ionicons
              name="close-circle-outline"
              size={22}
              color={colors.textMuted}
            />
          </Pressable>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  badge: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentFill,
  },
  // Sol alt köşe: üstte gün sayısı ve grup planı, sağ altta "+2" var.
  concertBadge: { bottom: 3, left: 3 },
  meetBadge: { top: 3, right: 3 },
  meetIcon: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  content: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  flex: { flex: 1 },
  monthBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  nav: { padding: 2 },
  month: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  year: { color: colors.textMuted, fontWeight: "600" },
  todayBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  todayText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  week: { flexDirection: "row", gap: 4 },
  weekday: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 6,
  },
  grid: { gap: 4 },
  cell: {
    borderRadius: 8,
    backgroundColor: colors.surface,
    overflow: "hidden",
    alignItems: "center",
    paddingTop: 4,
  },
  cellToday: { borderWidth: 1.5, borderColor: colors.accent },
  cellSelected: { borderWidth: 2.5, borderColor: colors.text },
  pastPoster: { opacity: 0.4 },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.25)" },
  dayNum: { color: colors.text, fontSize: 13, fontWeight: "700" },
  dayPast: { color: colors.textMuted, fontWeight: "500" },
  dayTodayText: { color: colors.accent, fontWeight: "900" },
  dayOnPoster: {
    color: colors.onImage,
    fontWeight: "900",
    textShadowColor: "#000",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
    marginTop: 4,
  },
  more: {
    position: "absolute",
    right: 3,
    bottom: 3,
    backgroundColor: colors.accentFill,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  moreText: { color: colors.text, fontSize: 11, fontWeight: "800" },
  spinner: { marginTop: 20 },
  section: { marginTop: 22, gap: 2 },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fonts.display,
    marginBottom: 6,
  },
  muted: { color: colors.textMuted, fontSize: 14 },
  empty: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 24,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  poster: {
    width: 44,
    height: 66,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
  },
  label: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
  remove: { padding: 4 },
  date: { alignItems: "flex-end", minWidth: 58 },
  dateDay: { color: colors.text, fontSize: 14, fontWeight: "700" },
  dateSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  showMore: { marginTop: 8, alignSelf: "flex-start" },
  showMoreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  discover: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 26,
  },
  discoverText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  lead: { color: colors.textMuted, fontSize: 12, marginTop: 6 },
});
