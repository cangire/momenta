import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ConcertSheet } from "@/components/concert-sheet";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { type Concert, type ConcertArtist, listConcerts } from "@/lib/concerts";
import { formatDate, t } from "@/lib/i18n";
import { localDayOf } from "@/lib/month-grid";
import { logError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

/** Sanatçı sayfasında "Konsere gidiyorum" ve bu sanatçının yaklaşan konserlerim. */
export function ConcertButton({ artist }: { artist: ConcertArtist & { personId: string } }) {
  const userId = useAuth().session?.user.id;
  const { personId } = artist;
  const [concerts, setConcerts] = useState<{ personId: string; items: Concert[] } | null>(null);
  /** Açık pencere: yeni kayıt ya da düzenlenen konser. */
  const [open, setOpen] = useState<"new" | Concert | null>(null);

  const load = useCallback(() => {
    if (!userId) return;
    let cancelled = false;
    listConcerts(userId, personId)
      .then((items) => !cancelled && setConcerts({ personId, items }))
      .catch((e) => logError(e, "concerts.load"));
    return () => {
      cancelled = true;
    };
  }, [userId, personId]);
  useEffect(load, [load]);

  if (!userId) return null;
  const today = localDayOf(new Date());
  const upcoming = concerts?.personId === personId ? concerts.items.filter((c) => c.day >= today) : [];

  return (
    <View style={styles.wrap}>
      {upcoming.map((c) => (
        <Pressable key={c.id} onPress={() => setOpen(c)} accessibilityRole="button" style={styles.concert}>
          <Ionicons name="ticket" size={18} color={colors.accent} />
          <Text style={styles.concertText} numberOfLines={2}>
            {[formatDate(new Date(`${c.day}T12:00:00`), { day: "numeric", month: "long", year: "numeric" }), c.venue]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}
      <Pressable onPress={() => setOpen("new")} accessibilityRole="button" style={styles.button}>
        <Ionicons name="ticket-outline" size={16} color={colors.text} />
        <Text style={styles.buttonText}>{t(upcoming.length ? "concert.another" : "concert.going")}</Text>
      </Pressable>
      {open ? (
        <ConcertSheet
          artist={artist}
          concert={open === "new" ? undefined : open}
          onClose={(changed) => {
            setOpen(null);
            if (changed) load();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  concert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
  },
  concertText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
