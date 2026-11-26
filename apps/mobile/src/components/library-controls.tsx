import { libraryStatusLabel, type LibraryEntry, type LibraryStatus, type MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { getLibraryEntry, removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";

const MAIN_STATUSES: LibraryStatus[] = ["completed", "in_progress", "planned"];
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

type Entry = Pick<LibraryEntry, "status" | "rating"> | null;

export function LibraryControls({ mediaId, type }: { mediaId: string; type: MediaType }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  // `loadedFor`: kaydın hangi içerik için yüklendiği — başka içeriğe geçince eski veri görünmesin.
  const [state, setState] = useState<{ loadedFor: string; entry: Entry } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getLibraryEntry(userId, mediaId)
      .then((entry) => !cancelled && setState({ loadedFor: mediaId, entry }))
      .catch(() => !cancelled && setState({ loadedFor: mediaId, entry: null }));
    return () => {
      cancelled = true;
    };
  }, [userId, mediaId]);

  const loaded = state?.loadedFor === mediaId;
  const entry = loaded ? state.entry : null;

  // İyimser güncelleme: ekranı hemen değiştir, hata olursa geri al.
  async function apply(next: Entry) {
    if (!userId) return;
    const previous = entry;
    setState({ loadedFor: mediaId, entry: next });
    setError(null);
    try {
      if (next) await saveLibraryEntry(userId, mediaId, next);
      else await removeLibraryEntry(userId, mediaId);
    } catch {
      setState({ loadedFor: mediaId, entry: previous });
      setError("Kaydedilemedi, tekrar dene.");
    }
  }

  function toggleStatus(status: LibraryStatus) {
    if (entry?.status === status) {
      apply(null); // Seçili duruma tekrar basmak kaydı kaldırır.
      return;
    }
    // "İstek listesi"nde puan anlamsız; diğerlerinde mevcut puanı koru.
    apply({ status, rating: status === "planned" ? null : (entry?.rating ?? null) });
  }

  function setRating(rating: number) {
    const next = entry?.rating === rating ? null : rating;
    // Puan verilen ama listede olmayan içerik "bitirdim" sayılır.
    const status = entry && entry.status !== "planned" ? entry.status : "completed";
    apply({ status, rating: next });
  }

  return (
    <View style={[styles.container, !loaded && styles.loading]} pointerEvents={loaded ? "auto" : "none"}>
      <View style={styles.statusRow}>
        {MAIN_STATUSES.map((s) => (
          <StatusButton
            key={s}
            label={libraryStatusLabel(type, s)}
            selected={entry?.status === s}
            onPress={() => toggleStatus(s)}
          />
        ))}
      </View>
      <Pressable onPress={() => toggleStatus("dropped")} hitSlop={8}>
        <Text style={[styles.dropped, entry?.status === "dropped" && styles.droppedSelected]}>
          {entry?.status === "dropped" ? "✕ Bıraktım" : "Bıraktım olarak işaretle"}
        </Text>
      </Pressable>

      {entry && entry.status !== "planned" ? (
        <View style={styles.ratingBlock}>
          <Text style={styles.ratingLabel}>
            Puanın{entry.rating ? `: ${entry.rating}/10` : ""}
          </Text>
          <View style={styles.ratingRow}>
            {RATINGS.map((r) => {
              const filled = entry.rating !== null && r <= entry.rating;
              return (
                <Pressable
                  key={r}
                  onPress={() => setRating(r)}
                  style={[styles.ratingDot, filled && styles.ratingDotFilled]}
                  accessibilityLabel={`${r} puan`}
                >
                  <Text style={[styles.ratingText, filled && styles.ratingTextFilled]}>{r}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function StatusButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.statusButton, selected && styles.statusSelected, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.statusText, selected && styles.statusTextSelected]}>
        {selected ? "✓ " : ""}
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, marginTop: 20, gap: 10 },
  loading: { opacity: 0.4 },
  statusRow: { flexDirection: "row", gap: 8 },
  statusButton: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statusSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  statusText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  statusTextSelected: { color: colors.text },
  dropped: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  droppedSelected: { color: colors.danger, fontWeight: "700" },
  ratingBlock: { marginTop: 6, gap: 8 },
  ratingLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  ratingRow: { flexDirection: "row", justifyContent: "space-between" },
  ratingDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  ratingDotFilled: { backgroundColor: "#FBBF24", borderColor: "#FBBF24" },
  ratingText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  ratingTextFilled: { color: "#1A1A1A" },
  error: { color: colors.danger, fontSize: 13, textAlign: "center" },
});
