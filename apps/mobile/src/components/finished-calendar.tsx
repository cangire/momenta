import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { MediaRow } from "@/components/media-row";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { finishedByDay, finishedInMonth, type FinishedItem } from "@/lib/finished";
import { t } from "@/lib/i18n";
import { isoDay, localDayOf, monthGrid, monthName, weekdayNames } from "@/lib/month-grid";
import { logError } from "@/lib/report-error";

/**
 * İstatistiklerim: o ay bitirilenler, Takvim ekranıyla aynı ay ızgarasında kapaklarıyla. Güne dokununca o gün
 * bitirilenler altında listelenir (tek içerikse doğrudan sayfası açılır).
 */
export function FinishedCalendar({ userId }: { userId: string }) {
  const today = localDayOf(new Date());
  const [cursor, setCursor] = useState(() => ({ y: new Date().getFullYear(), m: new Date().getMonth() }));
  const [selected, setSelected] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ key: string; items: FinishedItem[]; failed: boolean } | null>(null);
  const key = `${cursor.y}-${cursor.m}`;

  useEffect(() => {
    let cancelled = false;
    const k = `${cursor.y}-${cursor.m}`;
    finishedInMonth(userId, cursor.y, cursor.m)
      .then((items) => !cancelled && setLoaded({ key: k, items, failed: false }))
      .catch((e) => {
        logError(e, "finishedCalendar.load");
        if (!cancelled) setLoaded({ key: k, items: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, cursor.y, cursor.m]);

  const current = loaded?.key === key ? loaded : null;
  const byDay = finishedByDay(current?.items ?? []);
  const now = new Date();
  const isThisMonth = cursor.y === now.getFullYear() && cursor.m === now.getMonth();
  const dayItems = selected ? (byDay.get(selected) ?? []) : [];

  function shift(delta: number) {
    setSelected(null);
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  function open(date: string, items: FinishedItem[]) {
    if (items.length === 1) router.push({ pathname: "/media/[id]", params: { id: items[0].id } });
    else setSelected((s) => (s === date ? null : date));
  }

  return (
    <View style={styles.box}>
      <View style={styles.bar}>
        <Text style={styles.month}>
          {monthName(cursor.m)} <Text style={styles.year}>{cursor.y}</Text>
        </Text>
        <Pressable
          onPress={() => shift(-1)}
          hitSlop={8}
          style={styles.nav}
          accessibilityRole="button"
          accessibilityLabel={t("common.a11y.previous")}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Pressable
          onPress={() => shift(1)}
          disabled={isThisMonth}
          hitSlop={8}
          style={[styles.nav, isThisMonth && styles.navOff]}
          accessibilityRole="button"
          accessibilityLabel={t("common.a11y.next")}
          accessibilityState={{ disabled: isThisMonth }}
        >
          <Ionicons name="chevron-forward" size={22} color={colors.text} />
        </Pressable>
      </View>
      <Text style={styles.count}>
        {!current
          ? " "
          : current.failed
            ? t("stats.calendarFailed")
            : current.items.length
              ? t("stats.calendarCount", { count: current.items.length })
              : t("stats.calendarEmpty")}
      </Text>
      <View style={styles.week}>
        {weekdayNames().map((w) => (
          <Text key={w} style={styles.weekday}>
            {w}
          </Text>
        ))}
      </View>
      {monthGrid(cursor.y, cursor.m).map((week, wi) => (
        <View key={wi} style={styles.week}>
          {week.map((d, di) => {
            if (d === null) return <View key={di} style={styles.blank} />;
            const date = isoDay(cursor.y, cursor.m, d);
            const items = byDay.get(date) ?? [];
            const top = items[0];
            return (
              <Pressable
                key={di}
                disabled={!top}
                onPress={() => open(date, items)}
                accessibilityRole={top ? "button" : undefined}
                accessibilityLabel={
                  top ? `${d} ${monthName(cursor.m)}, ${items.map((i) => i.title).join(", ")}` : undefined
                }
                style={styles.cell}
              >
                {top?.posterUrl ? (
                  <PosterImage
                    source={top.posterUrl}
                    type={top.type}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : null}
                <Text style={[styles.day, top && styles.dayOn]}>{d}</Text>
                {items.length > 1 ? <Text style={styles.more}>+{items.length - 1}</Text> : null}
                {/* Çerçeve ayrı katmanda: hücrenin boyunu değiştirmesin. */}
                {date === today || date === selected ? (
                  <View style={[styles.ring, date === selected && styles.ringOn]} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
      {dayItems.length ? (
        <View style={styles.list}>
          {dayItems.map((i) => (
            <Link key={i.id} href={{ pathname: "/media/[id]", params: { id: i.id } }} asChild>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                <MediaRow item={{ ...i, originalTitle: null, year: null, genres: [] }} />
              </Pressable>
            </Link>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 5 },
  bar: { flexDirection: "row", alignItems: "center", gap: 14 },
  month: { flex: 1, color: colors.text, fontSize: 30, letterSpacing: -0.5, fontFamily: fonts.display },
  year: { color: colors.textMuted },
  nav: { padding: 4 },
  navOff: { opacity: 0.3 },
  count: { color: colors.textMuted, fontSize: 15, marginBottom: 8 },
  week: { flexDirection: "row", gap: 5 },
  weekday: { flex: 1, color: colors.textMuted, fontSize: 12, fontWeight: "600", textAlign: "center" },
  blank: { flex: 1 },
  cell: { flex: 1, aspectRatio: 0.69, borderRadius: 5, backgroundColor: colors.surface, overflow: "hidden" },
  ring: { ...StyleSheet.absoluteFill, borderWidth: 2, borderRadius: 5, borderColor: colors.accent },
  ringOn: { borderColor: colors.text },
  day: { color: colors.textMuted, fontSize: 12, fontWeight: "600", paddingHorizontal: 5, paddingVertical: 2 },
  dayOn: {
    alignSelf: "flex-start",
    color: colors.text,
    backgroundColor: colors.bg,
    borderBottomRightRadius: 5,
    overflow: "hidden",
  },
  more: {
    position: "absolute",
    right: 0,
    bottom: 0,
    color: colors.bg,
    backgroundColor: colors.accent,
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 4,
    borderTopLeftRadius: 5,
    overflow: "hidden",
  },
  list: { marginTop: 8 },
});
