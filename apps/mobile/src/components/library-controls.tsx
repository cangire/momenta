import { hasReadProgress, type LibraryEntry, type LibraryStatus, type MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FinishRow } from "@/components/finish-row";
import { FinishedBanner } from "@/components/finished-banner";
import { Pressable } from "@/components/pressable";
import { RatingPicker } from "@/components/rating-picker";
import { colors } from "@/constants/colors";
import { finishVerb } from "@/lib/finish";
import { getAiring, getLibraryEntry, removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";
import { tap } from "@/lib/haptics";
import { libraryStatusLabel, ownedPlatformLabels, shortProvider } from "@/lib/labels";
import { t } from "@/lib/i18n";

const MAIN_STATUSES: LibraryStatus[] = ["completed", "in_progress", "planned"];
const CHANNEL_STATUSES: LibraryStatus[] = ["in_progress", "planned"];
/** Sezonu süren dizi, yayını süren podcast: henüz bitirilemez, onun yerine bırakılabilir. */
const AIRING_STATUSES: LibraryStatus[] = ["in_progress", "planned", "dropped"];

type Entry = Pick<LibraryEntry, "status" | "rating" | "owned" | "ownedPlatform" | "watchProvider"> | null;

/** "Nerede izliyorsun?" sorulan türler ve durumlar. */
const WATCHABLE: MediaType[] = ["movie", "tv", "anime"];
/** İçeriğin Türkiye'deki platformu bilinmiyorsa gösterilen yaygın platformlar. */
export const COMMON_WATCH_PROVIDERS = [
  "Netflix",
  "Amazon Prime Video",
  "Disney Plus",
  "HBO Max",
  "Exxen",
  "Gain",
  "TOD",
  "Tabii",
  "puhutv",
  "TV+",
  "Apple TV+",
  "MUBI",
  "YouTube",
];

/** Sahiplik seçeneği gösterilen türler (satın alınan şeyler). */
const OWNABLE: MediaType[] = ["game", "book", "manga", "novel", "comic", "audiobook"];
const GAME_PLATFORMS = ["steam", "epic", "gog", "playstation", "xbox", "switch", "physical", "other"];

interface Props {
  mediaId: string;
  type: MediaType;
  /** Alt tür: YouTube kanalında durumlar "Takip etmek istiyorum / Takip ediyorum" (bitirme yok). */
  sub?: string | null;
  /** Dizi / anime: sezonu sürüyor (bkz. isAiring); "İzledim" yerine "Bıraktım" gösterilir. */
  airing?: boolean;
  /** Değişince kayıt yeniden okunur (ör. yorumdan puan verildiğinde). */
  syncKey?: number;
  /** Kayıt değiştikten sonra çağrılır — yorumlar bölümü puanı tazelesin. */
  onChange?: () => void;
  /** İçeriğin Türkiye'de izlenebildiği platformlar ("Nerede izliyorsun?" seçenekleri; boşsa yaygın platformlar). */
  watchOptions?: string[];
}

export function LibraryControls({ mediaId, type, sub, airing = false, syncKey = 0, onChange, watchOptions }: Props) {
  const { session } = useAuth();
  const userId = session?.user.id;
  // `loadedFor`: kaydın hangi içerik için yüklendiği — başka içeriğe geçince eski veri görünmesin.
  const [state, setState] = useState<{ loadedFor: string; entry: Entry; active?: boolean } | null>(null);
  // Az önce "bitirdim" denilen içerik: kutu sıçrayarak gelir.
  const [justDone, setJustDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // Podcastin yayında olup olmadığı kayıtla birlikte gelir: düğmeler sonradan yer değiştirmesin.
    Promise.all([
      getLibraryEntry(userId, mediaId).catch(() => null),
      type === "podcast" ? getAiring(mediaId, 2000) : false,
    ]).then(([entry, active]) => !cancelled && setState({ loadedFor: mediaId, entry, active }));
    return () => {
      cancelled = true;
    };
  }, [userId, mediaId, type, syncKey]);

  const loaded = state?.loadedFor === mediaId;
  const entry = loaded ? state.entry : null;

  // İyimser güncelleme: ekranı hemen değiştir, hata olursa geri al.
  async function apply(next: Entry) {
    if (!userId) return;
    tap();
    const previous = entry;
    const active = state?.active;
    setState({ loadedFor: mediaId, entry: next, active });
    setJustDone(next?.status === "completed" && previous?.status !== "completed" ? mediaId : null);
    setError(null);
    try {
      if (next && next.status === previous?.status) await saveLibraryEntry(userId, mediaId, next, { quiet: true });
      else if (next) await saveLibraryEntry(userId, mediaId, next);
      else await removeLibraryEntry(userId, mediaId);
      onChange?.();
    } catch {
      setState({ loadedFor: mediaId, entry: previous, active });
      setError(t("libraryControls.saveFailed"));
    }
  }

  const owned = entry?.owned ?? false;
  const ownedPlatform = entry?.ownedPlatform ?? null;

  function toggleStatus(status: LibraryStatus) {
    if (entry?.status === status) {
      // Seçili duruma tekrar basmak kaydı kaldırır; sahip olunan içerik ise "sırada" kalır.
      apply(owned && status !== "planned" ? { ...entry, status: "planned", rating: null } : null);
      return;
    }
    // "İstek listesi"nde puan anlamsız; diğerlerinde mevcut puanı koru.
    apply({
      status,
      rating: status === "planned" ? null : (entry?.rating ?? null),
      owned,
      ownedPlatform,
      watchProvider: entry?.watchProvider,
    });
  }

  function toggleOwned() {
    if (!entry) {
      // Aldım ama başlamadım → "Sırada bekleyenler".
      apply({ status: "planned", rating: null, owned: true, ownedPlatform: null });
      return;
    }
    apply({ ...entry, owned: !owned, ownedPlatform: owned ? null : entry.ownedPlatform });
  }

  function setPlatform(platform: string) {
    if (!entry) return;
    apply({ ...entry, owned: true, ownedPlatform: entry.ownedPlatform === platform ? null : platform });
  }

  function setRating(next: number | null) {
    // Puan verilen ama listede olmayan içerik "bitirdim" sayılır.
    const status = entry && entry.status !== "planned" ? entry.status : "completed";
    apply({ status, rating: next, owned, ownedPlatform, watchProvider: entry?.watchProvider });
  }

  // Seçili olana tekrar basmak seçimi kaldırır.
  function setWatchProvider(name: string) {
    if (!entry) return;
    apply({ ...entry, watchProvider: entry.watchProvider === name ? null : name });
  }

  const watchProvider = entry?.watchProvider ?? null;
  const askWatch =
    WATCHABLE.includes(type) && !!entry && (entry.status === "in_progress" || entry.status === "completed");
  const watchList = (() => {
    const base = watchOptions?.length ? watchOptions : COMMON_WATCH_PROVIDERS;
    // Seçili platform listede yoksa (ör. içerik platformdan kalktı) yine görünsün.
    return watchProvider && !base.includes(watchProvider) ? [watchProvider, ...base] : base;
  })();

  // Daha önce "İzledim" denmişse seçimi görünür kalır.
  const unfinished = (airing || (loaded && !!state.active)) && entry?.status !== "completed";
  // Bölüm takibi olan türlerde kutu ilerleme kartında (EpisodeProgress).
  const ownBanner =
    type === "tv" || type === "anime" || hasReadProgress(type) || (type === "youtube" && sub === "playlist");
  const statuses = sub === "channel" ? CHANNEL_STATUSES : unfinished ? AIRING_STATUSES : MAIN_STATUSES;

  return (
    <View style={[styles.container, !loaded && styles.loading]} pointerEvents={loaded ? "auto" : "none"}>
      <View style={styles.statusRow}>
        {statuses.map((s) => (
          <StatusButton
            key={s}
            label={s === "dropped" ? t("libraryControls.dropped") : libraryStatusLabel(type, s, sub)}
            selected={entry?.status === s}
            done={s === "completed"}
            onPress={() => toggleStatus(s)}
          />
        ))}
      </View>
      {entry?.status === "completed" && !ownBanner ? (
        <FinishedBanner
          title={t(`libraryControls.done.${finishVerb(type)}`)}
          sub={t("libraryControls.doneSub")}
          pop={justDone === mediaId}
          type={type}
        />
      ) : null}
      {OWNABLE.includes(type) ? (
        <View style={styles.ownedBlock}>
          <Pressable onPress={toggleOwned} style={[styles.ownedToggle, owned && styles.ownedToggleOn]} hitSlop={6}>
            <Text style={[styles.ownedText, owned && styles.ownedTextOn]}>
              {owned
                ? `✓ ${t("libraryControls.iOwnIt")}`
                : type === "book"
                  ? t("libraryControls.boughtBook")
                  : type === "manga" || type === "novel" || type === "comic"
                    ? t("libraryControls.boughtVolumes")
                    : type === "audiobook"
                      ? t("libraryControls.boughtBook")
                      : t("libraryControls.boughtGame")}
            </Text>
          </Pressable>
          {owned && type === "game" ? (
            <View style={styles.platformRow}>
              {GAME_PLATFORMS.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPlatform(p)}
                  style={[styles.platformChip, ownedPlatform === p && styles.platformChipOn]}
                  hitSlop={4}
                >
                  <Text style={[styles.platformText, ownedPlatform === p && styles.platformTextOn]}>
                    {ownedPlatformLabels()[p]}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {askWatch ? (
        <View style={styles.ownedBlock} testID="watch-provider">
          <Text style={styles.watchLabel}>
            {watchProvider
              ? t(entry?.status === "completed" ? "libraryControls.watchedOn" : "libraryControls.watchingOn", {
                  provider: watchProvider,
                })
              : t("libraryControls.whereWatching")}
          </Text>
          <View style={styles.platformRow}>
            {watchList.map((p) => (
              <Pressable
                key={p}
                onPress={() => setWatchProvider(p)}
                style={[styles.platformChip, watchProvider === p && styles.platformChipOn]}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityState={{ selected: watchProvider === p }}
              >
                <Text style={[styles.platformText, watchProvider === p && styles.platformTextOn]}>
                  {shortProvider(p)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {unfinished ? null : (
        <Pressable onPress={() => toggleStatus("dropped")} hitSlop={8}>
          <Text style={[styles.dropped, entry?.status === "dropped" && styles.droppedSelected]}>
            {entry?.status === "dropped" ? `✕ ${t("libraryControls.dropped")}` : t("libraryControls.markDropped")}
          </Text>
        </Pressable>
      )}

      {entry && entry.status !== "planned" ? (
        <View style={styles.ratingBlock}>
          <Text style={styles.ratingLabel}>
            {entry.rating
              ? t("libraryControls.yourRatingValue", { rating: entry.rating })
              : t("libraryControls.yourRating")}
          </Text>
          <RatingPicker value={entry.rating} onChange={setRating} />
        </View>
      ) : null}

      {userId && entry?.status === "completed" ? (
        <FinishRow userId={userId} mediaId={mediaId} type={type} syncKey={syncKey} onChange={onChange} />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function StatusButton({
  label,
  selected,
  done,
  onPress,
}: {
  label: string;
  selected: boolean;
  /** "İzledim / Okudum": seçilince yeşil. */
  done: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.statusButton,
        selected && (done ? styles.statusDone : styles.statusSelected),
        pressed && { opacity: 0.7 },
      ]}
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
  statusSelected: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  statusDone: { backgroundColor: colors.okFill, borderColor: colors.ok },
  statusText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  statusTextSelected: { color: colors.text },
  ownedBlock: { gap: 8 },
  ownedToggle: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  ownedToggleOn: { backgroundColor: colors.okFill, borderColor: colors.okFill },
  ownedText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  ownedTextOn: { color: colors.text },
  platformRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  watchLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  platformChip: { borderRadius: 8, backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 5 },
  platformChipOn: { backgroundColor: colors.okFill },
  platformText: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  platformTextOn: { color: colors.text },
  dropped: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  droppedSelected: { color: colors.danger, fontWeight: "700" },
  ratingBlock: { marginTop: 6, gap: 8 },
  ratingLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  error: { color: colors.danger, fontSize: 13, textAlign: "center" },
});
