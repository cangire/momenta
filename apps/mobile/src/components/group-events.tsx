import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import {
  createEvent,
  deleteEvent,
  formatWhen,
  getUpcomingEvents,
  respond,
  type GroupEvent,
  type Rsvp,
} from "@/lib/group-events";

const RSVP: { key: Rsvp; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "yes", label: "Katılıyorum", icon: "checkmark-circle" },
  { key: "maybe", label: "Belki", icon: "help-circle" },
  { key: "no", label: "Katılamam", icon: "close-circle" },
];

const TIMES = ["18:00", "19:00", "20:00", "20:30", "21:00", "21:30", "22:00", "23:00"];

/** Seçilen zaman geçmişte mi (düğmeye basılınca çağrılır). */
const isPast = (d: Date) => d.getTime() < Date.now();

function nextDays(n: number) {
  const out: { label: string; date: Date }[] = [];
  const today = new Date();
  for (let i = 0; i < n; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const name =
      i === 0
        ? "Bugün"
        : i === 1
          ? "Yarın"
          : d.toLocaleDateString("tr-TR", { weekday: "short", day: "numeric", month: "short" });
    out.push({ label: name, date: d });
  }
  return out;
}

/**
 * Grup sohbetinin üstünde: yaklaşan izleme planları (katılım düğmeleriyle) ve "İzleme planla".
 * `media`: grubun konusu varsa plan ona bağlanır.
 */
export function GroupEvents({
  groupId,
  myId,
  media,
}: {
  groupId: string;
  myId: string | undefined;
  media: { id: string; title: string } | null;
}) {
  const [events, setEvents] = useState<GroupEvent[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(0);
  const [time, setTime] = useState("21:00");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      getUpcomingEvents(groupId)
        .then(setEvents)
        .catch(() => {}),
    [groupId],
  );

  useEffect(() => {
    let cancelled = false;
    getUpcomingEvents(groupId)
      .then((e) => !cancelled && setEvents(e))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const days = nextDays(10);

  async function create() {
    const [h, m] = time.split(":").map(Number);
    const d = days[day].date;
    const startsAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
    if (isPast(startsAt)) {
      setError("Geçmiş bir saat seçtin.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createEvent({
        groupId,
        title: title.trim() || (media ? `${media.title} izleme` : "Birlikte izleme"),
        startsAt,
        note,
        mediaId: media?.id ?? null,
      });
      setOpen(false);
      setTitle("");
      setNote("");
      await load();
    } catch {
      setError("Plan oluşturulamadı.");
    } finally {
      setSaving(false);
    }
  }

  async function answer(e: GroupEvent, r: Rsvp) {
    // İyimser güncelleme
    setEvents((prev) =>
      prev.map((x) =>
        x.id !== e.id
          ? x
          : {
              ...x,
              mine: r,
              counts: {
                ...x.counts,
                ...(x.mine ? { [x.mine]: x.counts[x.mine] - 1 } : {}),
                [r]: x.counts[r] + (x.mine === r ? 0 : 1),
              } as GroupEvent["counts"],
            },
      ),
    );
    await respond(e.id, r).catch(load);
  }

  return (
    <View style={styles.wrap}>
      {events.map((e) => (
        <View key={e.id} style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="calendar" size={18} color={colors.accent} />
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={2}>
                {e.title}
              </Text>
              <Text style={styles.when}>{formatWhen(e.startsAt)}</Text>
            </View>
            {e.createdBy === myId ? (
              <Pressable onPress={() => deleteEvent(e.id).then(load)} hitSlop={8} accessibilityLabel="Planı sil">
                <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
          {e.note ? <Text style={styles.note}>{e.note}</Text> : null}
          <View style={styles.rsvpRow}>
            {RSVP.map((r) => (
              <Pressable
                key={r.key}
                onPress={() => answer(e, r.key)}
                style={[styles.rsvp, e.mine === r.key && styles.rsvpOn]}
              >
                <Ionicons name={r.icon} size={14} color={e.mine === r.key ? colors.text : colors.textMuted} />
                <Text style={[styles.rsvpText, e.mine === r.key && styles.rsvpTextOn]}>
                  {r.label} {e.counts[r.key] ? e.counts[r.key] : ""}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      <Pressable onPress={() => setOpen(true)} style={styles.planButton}>
        <Ionicons name="calendar-outline" size={15} color={colors.text} />
        <Text style={styles.planText}>İzleme planla</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>İzleme planla</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={8}>
              <Ionicons name="close" size={26} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Ad</Text>
            <TextInput
              style={styles.input}
              placeholder={media ? `${media.title} izleme` : "Birlikte izleme"}
              placeholderTextColor={colors.textMuted}
              value={title}
              onChangeText={setTitle}
              maxLength={100}
            />
            <Text style={styles.label}>Gün</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {days.map((d, i) => (
                <Pressable key={d.label} onPress={() => setDay(i)} style={[styles.chip, day === i && styles.chipOn]}>
                  <Text style={[styles.chipText, day === i && styles.chipTextOn]}>{d.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.label}>Saat</Text>
            <View style={styles.wrapChips}>
              {TIMES.map((t) => (
                <Pressable key={t} onPress={() => setTime(t)} style={[styles.chip, time === t && styles.chipOn]}>
                  <Text style={[styles.chipText, time === t && styles.chipTextOn]}>{t}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Not (isteğe bağlı)</Text>
            <TextInput
              style={styles.input}
              placeholder="ör. Discord'da buluşalım, 3. bölümden devam"
              placeholderTextColor={colors.textMuted}
              value={note}
              onChangeText={setNote}
              maxLength={300}
            />
            <Text style={styles.hint}>
              Gruptakilere bildirim gider; başlamadan yaklaşık 1 saat önce katılanlara hatırlatırız.
            </Text>
            <ErrorText>{error}</ErrorText>
            {saving ? <ActivityIndicator color={colors.accent} /> : null}
          </ScrollView>
          <View style={styles.footer}>
            <Button title="Planı oluştur" onPress={create} loading={saving} />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  flex: { flex: 1, gap: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  when: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  note: { color: colors.textSoft, fontSize: 13 },
  rsvpRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  rsvp: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  rsvpOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  rsvpText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  rsvpTextOn: { color: colors.text },
  planButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  planText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHeader: { flexDirection: "row", alignItems: "center", padding: 20 },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 18, fontWeight: "800" },
  sheetBody: { paddingHorizontal: 20, gap: 10, paddingBottom: 20 },
  label: { color: colors.textSoft, fontSize: 13, fontWeight: "700", marginTop: 6 },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    fontSize: 15,
    padding: 12,
  },
  chips: { gap: 8 },
  wrapChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 6 },
  footer: { padding: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
