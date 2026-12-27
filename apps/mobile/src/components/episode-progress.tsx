import Ionicons from "@expo/vector-icons/Ionicons";
import { hasReadProgress, type LibraryStatus, type MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { EpisodeTalkLink } from "@/components/episode-talk-link";
import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { colors } from "@/constants/colors";
import { getLibraryEntry, saveProgress } from "@/lib/library";
import { shortDate } from "@/lib/calendar";
import { catchUpTarget, hasAired, noticesPaused } from "@/lib/progress";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

interface Undo {
  mediaId: string;
  season: number;
  episode: number;
  status: LibraryStatus | null;
}

/**
 * Dizi / anime bölüm takibi: "2. sezon · 5. bölüm". "Sonraki bölüm" ile ilerler; sezon sonunda bir sonraki
 * sezona geçer, son bölümde içeriği "izledim" yapar. Sezon başına bölüm sayısı bilinmiyorsa sınırsız ilerler.
 *
 * Manga / novel okuma ilerlemesi de aynı kayıtta (progress_episode): mangada bölüm, novelde cilt; tek "sezon".
 * Sayıya dokunup doğrudan numara yazılabilir; "Güncele gel" yayınlanan son bölüme götürür (geri alınabilir).
 */
export function EpisodeProgress({
  mediaId,
  type,
  seasonEpisodes,
  lastAired,
  nextAiring,
  readTotal,
  ongoing = false,
  videoSeries = false,
  syncKey = 0,
  onChange,
}: {
  mediaId: string;
  type: MediaType;
  seasonEpisodes: number[] | null | undefined;
  /** Yayınlanan son bölüm: "Güncele gel" oraya götürür. */
  lastAired?: { season: number; episode: number } | null;
  /** Sıradaki bölüm: güncel olana günü yazılır. */
  nextAiring?: { season: number; episode: number; date: string } | null;
  /** Manga: toplam bölüm, novel: toplam cilt (devam eden serilerde çoğu zaman bilinmez). */
  readTotal?: number | null;
  /** Seri devam ediyor: toplam sayı eski olabilir, sona gelince otomatik "okudum" yapılmaz. */
  ongoing?: boolean;
  /** YouTube serisi (oynatma listesi): video sırasıyla ilerler. */
  videoSeries?: boolean;
  syncKey?: number;
  onChange?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [state, setState] = useState<{
    key: string;
    season: number;
    episode: number;
    status: LibraryStatus | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  /** "Güncele gel"den önceki yer: yanlış dokunuş geri alınabilsin. */
  const [undo, setUndo] = useState<Undo | null>(null);
  const key = `${mediaId}:${syncKey}`;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getLibraryEntry(userId, mediaId)
      .then((e) => {
        if (cancelled) return;
        setState({
          key,
          season: e?.progress?.season ?? 1,
          episode: e?.progress?.episode ?? 0,
          status: e?.status ?? null,
        });
      })
      .catch((e) => logError(e, "episode-progress.load"));
    return () => {
      cancelled = true;
    };
  }, [userId, mediaId, key]);

  // "read": tek sezonlu sayaç (manga bölüm, novel cilt, çizgi roman sayı, YouTube serisinde video).
  const read = hasReadProgress(type) || (type === "youtube" && videoSeries);
  if (type !== "tv" && type !== "anime" && !read) return null;
  const videos = type === "youtube";
  const current = state?.key === key ? state : null;
  if (!current) return null;

  const volumes = type === "novel";
  const issues = type === "comic";
  const seasons = read ? (readTotal && !ongoing ? [readTotal] : null) : seasonEpisodes?.length ? seasonEpisodes : null;
  // Okuma serisinde bilinen toplam (devam ediyorsa yalnızca bilgi; sınır değil).
  const readKnown = read && readTotal ? readTotal : null;
  const seasonCount = seasons?.length ?? null;
  const inSeason = seasons ? (seasons[current.season - 1] ?? null) : null;
  const finished = current.status === "completed";

  async function save(season: number, episode: number, undoTo: Undo | null = null, restore?: LibraryStatus) {
    if (!userId) return;
    // Son sezonun son bölümü: bitti (yayınlanmadan bitmiş sayılmaz).
    const done =
      !!seasons &&
      season === seasons.length &&
      episode >= (seasons[season - 1] ?? Infinity) &&
      hasAired({ season, episode }, lastAired);
    const status = restore
      ? restore
      : done
        ? "completed"
        : current!.status === "completed" || !current!.status || current!.status === "planned"
          ? "in_progress"
          : undefined;
    setSaving(true);
    setError(null);
    try {
      await saveProgress(userId, mediaId, { season, episode }, status);
      setState({ key, season, episode, status: status ?? current!.status ?? "in_progress" });
      setUndo(undoTo);
      onChange?.();
    } catch {
      setError(t("episodeProgress.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  function next() {
    if (inSeason !== null && current!.episode >= inSeason && seasonCount && current!.season < seasonCount) {
      return save(current!.season + 1, 1);
    }
    return save(current!.season, current!.episode + 1);
  }

  function submitTyped() {
    const n = Number.parseInt(typed ?? "", 10);
    setTyped(null);
    if (!Number.isFinite(n) || n < 0 || n === current!.episode) return;
    void save(current!.season, inSeason !== null ? Math.min(n, inSeason) : n);
  }

  const unitN = (n: number) =>
    !read || videos
      ? videos
        ? t("episodeProgress.videoN", { n })
        : t("episodeProgress.episodeN", { n })
      : issues
        ? t("episodeProgress.issueN", { n })
        : volumes
          ? t("episodeProgress.volumeN", { n })
          : t("episodeProgress.chapterN", { n });
  const ofText = (count: number) =>
    !read || videos
      ? videos
        ? t("episodeProgress.ofVideos", { count })
        : t("episodeProgress.ofEpisodes", { count })
      : issues
        ? t("episodeProgress.ofIssues", { count })
        : volumes
          ? t("episodeProgress.ofVolumes", { count })
          : t("episodeProgress.ofChapters", { count });
  const nextText = videos
    ? current.episode === 0
      ? t("episodeProgress.watchedFirstVideo")
      : t("episodeProgress.watchedNextVideo")
    : current.episode === 0
      ? !read
        ? t("episodeProgress.watchedFirst")
        : issues
          ? t("episodeProgress.readFirstIssue")
          : volumes
            ? t("episodeProgress.readFirstVolume")
            : t("episodeProgress.readFirstChapter")
      : !read
        ? t("episodeProgress.watchedNext")
        : issues
          ? t("episodeProgress.readNextIssue")
          : volumes
            ? t("episodeProgress.readNextVolume")
            : t("episodeProgress.readNextChapter");

  const placeText = (season: number, episode: number) =>
    episode === 0
      ? t("episodeProgress.notStarted")
      : `${seasonCount && seasonCount > 1 ? `${t("episodeProgress.seasonN", { n: season })} ` : ""}${unitN(episode)}`;
  // Bitirdim deyip bölüm işaretlememiş olana gösterilmez.
  const target = read || (finished && current.episode === 0) ? null : catchUpTarget(seasons, lastAired, current);
  // Yayınlanan her şeyi izlemiş: "Sonraki bölümü izledim" yerine sıradakinin günü. "+" yine ilerletir (erken izleyen olabilir).
  const caughtUp =
    !read && !!lastAired && !hasAired({ season: current.season, episode: current.episode + 1 }, lastAired);
  const upcoming = nextAiring && !hasAired(nextAiring, current) ? nextAiring : null;
  // Bölüm işaretlemeyene bildirim gider; dizisi tamamlanmışta beklenen yeni bölüm yok.
  const paused =
    !!target &&
    !target.all &&
    current.status === "in_progress" &&
    (current.episode > 0 || current.season > 1) &&
    noticesPaused(seasons, lastAired, current);
  const before = undo?.mediaId === mediaId ? undo : null;
  const atEnd = !!seasons && current.season === seasons.length && current.episode >= (inSeason ?? Infinity);
  const allAired = atEnd && hasAired(current, lastAired);
  const percent =
    seasons && seasons.length
      ? Math.round(
          ((seasons.slice(0, current.season - 1).reduce((a, b) => a + b, 0) + current.episode) /
            seasons.reduce((a, b) => a + b, 0)) *
            100,
        )
      : null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons
          name={videos ? "logo-youtube" : read ? "book-outline" : "tv-outline"}
          size={18}
          color={colors.accent}
        />
        <Text style={styles.title}>
          {read && !videos ? t("episodeProgress.readTitle") : t("episodeProgress.title")}
        </Text>
        {percent !== null ? (
          <Text style={styles.percent}>{t("episodeProgress.percent", { percent: Math.min(100, percent) })}</Text>
        ) : null}
      </View>

      {seasonCount && seasonCount > 1 ? (
        <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasons}>
          {seasons!.map((count, i) => {
            const n = i + 1;
            const on = n === current.season;
            return (
              <Pressable
                key={n}
                onPress={() => n !== current.season && save(n, 0)}
                style={[styles.season, on && styles.seasonOn]}
              >
                <Text style={[styles.seasonText, on && styles.seasonTextOn]}>
                  {t("episodeProgress.seasonN", { n })}
                </Text>
                <Text style={[styles.seasonCount, on && styles.seasonTextOn]}>
                  {t("episodeProgress.episodes", { count })}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <View style={styles.stepRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.a11y.decrease")}
          onPress={() => current.episode > 0 && save(current.season, current.episode - 1)}
          disabled={saving || current.episode === 0}
          hitSlop={8}
          style={styles.stepper}
        >
          <Ionicons name="remove" size={20} color={current.episode === 0 ? colors.border : colors.text} />
        </Pressable>
        {typed !== null ? (
          <View style={styles.position}>
            <TextInput
              value={typed}
              onChangeText={(v) => setTyped(v.replace(/[^0-9]/g, ""))}
              onBlur={submitTyped}
              keyboardType="number-pad"
              returnKeyType="done"
              autoFocus
              selectTextOnFocus
              maxLength={5}
              style={[styles.positionText, styles.input]}
            />
          </View>
        ) : (
          <Pressable
            style={styles.position}
            disabled={saving}
            accessibilityRole="button"
            accessibilityHint={t("episodeProgress.typeHint")}
            onPress={() => setTyped(String(current.episode))}
            hitSlop={6}
          >
            <Text style={styles.positionText}>
              {seasonCount && seasonCount > 1 ? `${t("episodeProgress.seasonN", { n: current.season })} · ` : ""}
              {current.episode === 0 ? t("episodeProgress.notStarted") : unitN(current.episode)}
            </Text>
            {inSeason ? (
              <Text style={styles.of}>{ofText(inSeason)}</Text>
            ) : readKnown ? (
              <Text style={styles.of}>{ofText(readKnown)}</Text>
            ) : null}
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.a11y.increase")}
          onPress={() => save(current.season, current.episode + 1)}
          disabled={saving || (inSeason !== null && current.episode >= inSeason)}
          hitSlop={8}
          style={styles.stepper}
        >
          <Ionicons
            name="add"
            size={20}
            color={inSeason !== null && current.episode >= inSeason ? colors.border : colors.text}
          />
        </Pressable>
      </View>

      {finished && atEnd ? (
        <Text style={styles.done}>{read ? t("episodeProgress.readFinished") : t("episodeProgress.finished")}</Text>
      ) : caughtUp && !allAired ? (
        <Text style={styles.done}>
          {upcoming
            ? t("episodeProgress.caughtUpNext", {
                at: placeText(upcoming.season, upcoming.episode),
                date: shortDate(upcoming.date).day,
              })
            : t("episodeProgress.caughtUp")}
        </Text>
      ) : caughtUp ? (
        // Son bölüm yayınlanmadan önce işaretlenmiş, dizi artık bitti.
        <Pressable onPress={() => save(current.season, current.episode)} disabled={saving} style={styles.next}>
          <Ionicons name="checkmark" size={18} color={colors.text} />
          <Text style={styles.nextText}>{t("episodeProgress.watchedAll")}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={next} disabled={saving || atEnd} style={[styles.next, atEnd && styles.nextOff]}>
          {saving ? (
            <ActivityIndicator color={colors.text} size="small" />
          ) : (
            <>
              <Ionicons name="checkmark" size={18} color={colors.text} />
              <Text style={styles.nextText}>{nextText}</Text>
            </>
          )}
        </Pressable>
      )}
      {before ? (
        <Pressable
          onPress={() => save(before.season, before.episode, null, before.status ?? undefined)}
          disabled={saving}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.catchUp}>
            {t("episodeProgress.undoCatchUp", { at: placeText(before.season, before.episode) })}
          </Text>
        </Pressable>
      ) : target ? (
        <Pressable
          onPress={() => save(target.season, target.episode, { ...current, mediaId })}
          disabled={saving}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.catchUp}>
            {target.all
              ? t("episodeProgress.watchedAll")
              : t("episodeProgress.catchUp", { at: placeText(target.season, target.episode) })}
          </Text>
        </Pressable>
      ) : null}
      {paused ? <Text style={styles.paused}>{t("episodeProgress.noticesPaused")}</Text> : null}
      {!read ? (
        <EpisodeTalkLink mediaId={mediaId} season={current.season} episode={Math.max(1, current.episode)} />
      ) : null}
      {read && ongoing ? <Text style={styles.of}>{t("episodeProgress.ongoing")}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
    gap: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "800" },
  percent: { color: colors.accent, fontSize: 14, fontWeight: "800" },
  seasons: { gap: 8 },
  season: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  seasonOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  seasonText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  seasonCount: { color: colors.textMuted, fontSize: 12 },
  seasonTextOn: { color: colors.text },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  position: { flex: 1, alignItems: "center" },
  positionText: { color: colors.text, fontSize: 17, fontWeight: "800" },
  of: { color: colors.textMuted, fontSize: 12 },
  input: {
    minWidth: 80,
    textAlign: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.accent,
    paddingVertical: 2,
  },
  next: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.accentFill,
    borderRadius: 12,
    paddingVertical: 11,
  },
  nextOff: { opacity: 0.4 },
  nextText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  paused: { color: colors.textMuted, fontSize: 12, lineHeight: 17, textAlign: "center" },
  catchUp: { color: colors.accent, fontSize: 14, fontWeight: "700", textAlign: "center" },
  done: { color: colors.ok, fontSize: 13, fontWeight: "700", textAlign: "center" },
  error: { color: colors.danger, fontSize: 12 },
});
