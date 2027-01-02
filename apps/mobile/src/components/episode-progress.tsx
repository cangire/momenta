import Ionicons from "@expo/vector-icons/Ionicons";
import { hasReadProgress, type LibraryStatus, type MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CatchUpButton } from "@/components/catch-up-button";
import { EpisodeJump } from "@/components/episode-jump";
import { EpisodeNext } from "@/components/episode-next";
import { EpisodeShortcuts } from "@/components/episode-shortcuts";
import { EpisodeStepper } from "@/components/episode-stepper";
import { EpisodeTalkLink } from "@/components/episode-talk-link";
import { RewatchMenu } from "@/components/rewatch-menu";
import { SeasonChips } from "@/components/season-chips";
import { UndoLink } from "@/components/undo-link";
import { logError } from "@/lib/report-error";
import { colors } from "@/constants/colors";
import { getLibraryEntry, saveProgress } from "@/lib/library";
import { restartAt, startAgain, undoStartAgain } from "@/lib/finish";
import { shortDate } from "@/lib/calendar";
import {
  canFinishSeason,
  catchUpTarget,
  finishedAt,
  finishPlace,
  hasAired,
  isBefore,
  isFarBack,
  isLastEpisode,
  noticesPaused,
  percentOf,
  rollSeason,
} from "@/lib/progress";
import { placeLabel, progressTexts, progressUnit } from "@/lib/progress-texts";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

interface Undo {
  season: number;
  episode: number;
  status: LibraryStatus | null;
  /** Tekrar izlemeye başlanmıştı: geri alınca ilk bitirme tarihi de döner. */
  again?: boolean;
  /** Geldiği yere dönülmüştü: geri alınca yeniden izlediği yere geçer, gelinen yer yine saklanır. */
  restart?: boolean;
}

/**
 * Dizi / anime bölüm takibi: "2. sezon · 5. bölüm". "Sonraki bölüm" ile ilerler; sezon sonunda bir sonraki
 * sezona geçer, son bölümde içeriği "izledim" yapar. Sezon başına bölüm sayısı bilinmiyorsa sınırsız ilerler.
 *
 * Manga / novel okuma ilerlemesi de aynı kayıtta (progress_episode): mangada bölüm, novelde cilt; tek "sezon".
 * "Kaldığın yeri yaz" ile numara doğrudan yazılır; "Güncele gel" yayınlanan son bölüme götürür (geri alınabilir).
 * "Bitirdim" denince son bölümde durur. Oradan ya da yarıdan çok geri gitmek (yeniden izlemek) önce sorulur;
 * yeniden izleyenin geldiği yer saklanır.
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
    /** Büyük atlamadan önceki yer (güncele gel, numara yaz, "Bitirdim"): yanlış dokunuş geri alınabilsin. */
    undo: Undo | null;
    /** Yeniden izlerken: daha önce geldiği yer. */
    kept: { season: number; episode: number } | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  /** Geri gidilmek istenen yer: "yeniden mi izliyorsun?" penceresi açık. */
  const [rewatch, setRewatch] = useState<{ season: number; episode: number } | null>(null);
  const key = `${mediaId}:${syncKey}`;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getLibraryEntry(userId, mediaId)
      .then((e) => {
        if (cancelled) return;
        const season = e?.progress?.season ?? 1;
        const episode = e?.progress?.episode ?? 0;
        const status = e?.status ?? null;
        setState((cur) => {
          const same = cur?.key.startsWith(`${mediaId}:`) ? cur : null;
          // Az önce "Bitirdim" denip son bölüme geçildi: eski yer geri alınabilir.
          const jumped =
            !!same && same.status !== "completed" && status === "completed" && isBefore(same, { season, episode });
          return {
            key,
            season,
            episode,
            status,
            kept: e?.kept ?? null,
            undo: jumped ? { season: same.season, episode: same.episode, status: same.status } : (same?.undo ?? null),
          };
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
  const saved = state?.key === key ? state : null;
  if (!saved) return null;

  const seasons = read ? (readTotal && !ongoing ? [readTotal] : null) : seasonEpisodes?.length ? seasonEpisodes : null;
  // Okuma serisinde bilinen toplam (devam ediyorsa yalnızca bilgi; sınır değil).
  const readKnown = read && readTotal ? readTotal : null;
  const finished = saved.status === "completed";
  const end = finishPlace(type, {
    seasonEpisodes: seasonEpisodes ?? null,
    lastAired,
    readTotal: readTotal ?? null,
    ongoing,
    videoSeries,
  });
  const actual = finished ? { ...saved, ...finishedAt(saved, end, seasons) } : saved;
  // Kayıt sezonun son bölümünde kalır (istatistik ve spoiler ona bakar); ekranda sonraki sezonun başı görünür.
  const current = { ...actual, ...rollSeason(seasons, lastAired, actual) };
  const seasonCount = seasons?.length ?? null;
  const inSeason = seasons ? (seasons[current.season - 1] ?? null) : null;

  const here: Undo = { season: actual.season, episode: actual.episode, status: actual.status };

  /** Kullanıcının seçtiği yer: bitirilmişte geri, yarıda kalmışta çok geri gidiliyorsa önce sorulur. */
  function go(season: number, episode: number, undoTo: Undo | null = null) {
    const to = { season, episode };
    if (finished ? actual.episode === 0 || isBefore(to, current) : isFarBack(to, actual)) setRewatch(to);
    else void save(season, episode, undoTo);
  }

  async function save(season: number, episode: number, undoTo: Undo | null = null, restore?: Undo, again = false) {
    if (!userId) return;
    // Son sezonun son bölümü: bitti (yayınlanmadan bitmiş sayılmaz).
    const done = isLastEpisode(seasons, lastAired, { season, episode });
    const restart = !!restore?.restart || again;
    const status = restore?.status
      ? restore.status
      : done
        ? "completed"
        : current.status === "completed" || !current.status || current.status === "planned"
          ? "in_progress"
          : undefined;
    setSaving(true);
    setError(null);
    try {
      const place = { season, episode };
      if (undoTo?.again) await startAgain(mediaId, place);
      else if (restore?.again) await undoStartAgain(mediaId, place);
      else if (restart) await restartAt(mediaId, place);
      else await saveProgress(userId, mediaId, place, status);
      const kept =
        actual.kept ?? (restart || undoTo?.again ? { season: actual.season, episode: actual.episode } : null);
      setState({
        key,
        season,
        episode,
        status: restart ? "in_progress" : (status ?? current.status ?? "in_progress"),
        undo: undoTo,
        kept: kept && isBefore(place, kept) ? kept : null,
      });
      onChange?.();
    } catch {
      setError(t("episodeProgress.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  function next() {
    if (inSeason !== null && current.episode >= inSeason && seasonCount && current.season < seasonCount) {
      return go(current.season + 1, 1);
    }
    return go(current.season, current.episode + 1, current.episode + 1 === inSeason ? here : null);
  }

  function back() {
    const first = current.episode === 0;
    const [season, episode] = first ? [current.season - 1, prevCount - 1] : [current.season, current.episode - 1];
    // Yarıda kalmışta tek adım düzeltmedir, sorulmaz.
    return finished ? go(season, episode) : void save(season, episode);
  }

  const text = progressTexts(progressUnit(type));
  const placeText = (season: number, episode: number) => placeLabel(progressUnit(type), seasonCount, season, episode);
  // Bitirdim deyip bölüm işaretlememiş olana gösterilmez.
  const target = read || (finished && actual.episode === 0) ? null : catchUpTarget(seasons, lastAired, current);
  // Yayınlanan her şeyi izlemiş: "Sonraki bölümü izledim" yerine sıradakinin günü. "+" yine ilerletir (erken izleyen olabilir).
  const caughtUp =
    !read && !!lastAired && !hasAired({ season: current.season, episode: current.episode + 1 }, lastAired);
  const upcoming =
    nextAiring && !hasAired(nextAiring, current)
      ? t("episodeProgress.nextOn", {
          at: placeText(nextAiring.season, nextAiring.episode),
          date: shortDate(nextAiring.date).day,
        })
      : null;
  // Bölüm işaretlemeyene bildirim gider; dizisi tamamlanmışta beklenen yeni bölüm yok.
  const paused =
    !!target &&
    !target.all &&
    current.status === "in_progress" &&
    (current.episode > 0 || current.season > 1) &&
    noticesPaused(seasons, lastAired, current.kept ?? current);
  const before = current.undo;
  // Son bölüme dönmek "bugün bitirdim" olurdu: orada düğme yok.
  const kept = !finished && current.kept && !isLastEpisode(seasons, lastAired, current.kept) ? current.kept : null;
  const prevCount = seasons?.[current.season - 2] ?? 0;
  // Önceki sezonun son bölümü işaretli, bu sezonun ilk bölümü sırada. Sezonu kendisi seçende (geri dönen) kutu çıkmaz.
  const seasonDone = !read && !caughtUp && actual.season < current.season;
  const canFinish = !read && canFinishSeason(seasons, lastAired, current);

  const atEnd = !!seasons && current.season === seasons.length && current.episode >= (inSeason ?? Infinity);
  const showFinished = finished && (actual.episode === 0 || atEnd || (end ? !isBefore(current, end) : false));
  const allAired = atEnd && hasAired(current, lastAired);
  const percent = showFinished ? 100 : percentOf(seasons, current);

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
          <Text style={[styles.percent, showFinished && styles.percentDone]}>
            {t("episodeProgress.percent", { percent })}
          </Text>
        ) : null}
      </View>

      {seasonCount && seasonCount > 1 ? (
        <SeasonChips seasons={seasons!} current={current.season} finished={showFinished} onSelect={(n) => go(n, 0)} />
      ) : null}

      <EpisodeStepper
        place={`${seasonCount && seasonCount > 1 ? `${t("episodeProgress.seasonN", { n: current.season })} · ` : ""}${
          current.episode > 0
            ? text.unitN(current.episode)
            : t(finished && actual.episode === 0 ? "episodeProgress.finishedTitle" : "episodeProgress.notStarted")
        }`}
        of={inSeason ? text.of(inSeason) : readKnown ? text.of(readKnown) : null}
        busy={saving}
        canBack={current.episode > 0 || prevCount > 0}
        canForward={inSeason === null || current.episode < inSeason}
        onBack={back}
        onForward={next}
        onType={() => setTyping(true)}
      />

      {typing ? (
        <EpisodeJump
          season={current.season}
          episode={current.episode}
          seasons={seasons}
          label={text.label}
          submitText={text.upToHere}
          onSubmit={(season, episode) => {
            setTyping(false);
            if (season !== actual.season || episode !== actual.episode) go(season, episode, here);
          }}
          onClose={() => setTyping(false)}
        />
      ) : null}
      <EpisodeNext
        type={type}
        seasonDone={
          seasonDone
            ? {
                title: t("episodeProgress.seasonFinished", { n: current.season - 1 }),
                sub: t("episodeProgress.upNext", { at: placeText(current.season, 1) }),
              }
            : null
        }
        state={showFinished ? "finished" : caughtUp ? (allAired ? "allAired" : "caughtUp") : "next"}
        upcoming={upcoming}
        read={read}
        pop={!!before}
        label={current.episode === 0 ? text.first : text.next}
        saving={saving}
        atEnd={atEnd}
        onNext={next}
        onFinish={() => save(current.season, current.episode)}
      />
      {target ? (
        <CatchUpButton
          label={
            target.all
              ? t("episodeProgress.watchedAll")
              : t("episodeProgress.catchUp", { at: placeText(target.season, target.episode) })
          }
          busy={saving}
          onPress={() => save(target.season, target.episode, here)}
        />
      ) : null}
      {kept ? (
        <CatchUpButton
          label={t("episodeProgress.backToKept", { at: placeText(kept.season, kept.episode) })}
          busy={saving}
          onPress={() => save(kept.season, kept.episode, { ...here, restart: true })}
        />
      ) : null}
      {paused ? <Text style={styles.paused}>{t("episodeProgress.noticesPaused")}</Text> : null}
      {!showFinished ? (
        <EpisodeShortcuts
          season={current.season}
          busy={saving}
          onSeasonDone={canFinish && inSeason ? () => go(current.season, inSeason, here) : null}
          onType={() => setTyping(true)}
        />
      ) : null}
      {before ? (
        <UndoLink
          at={placeText(before.season, before.episode)}
          busy={saving}
          onPress={() => save(before.season, before.episode, null, before)}
        />
      ) : null}
      {!read ? (
        <EpisodeTalkLink mediaId={mediaId} season={actual.season} episode={Math.max(1, actual.episode)} />
      ) : null}
      {read && ongoing ? <Text style={styles.of}>{t("episodeProgress.ongoing")}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {rewatch ? (
        <RewatchMenu
          ask={finished ? text.again : text.restart}
          from={finished ? null : placeText(actual.season, actual.episode)}
          at={
            rewatch.episode === 0 && seasonCount && seasonCount > 1
              ? t("episodeProgress.seasonN", { n: rewatch.season })
              : placeText(rewatch.season, Math.max(1, rewatch.episode))
          }
          onYes={() =>
            finished
              ? void save(rewatch.season, rewatch.episode, { ...here, again: true })
              : void save(rewatch.season, rewatch.episode, null, undefined, true)
          }
          onFix={finished ? undefined : () => void save(rewatch.season, rewatch.episode, here)}
          onClose={() => setRewatch(null)}
        />
      ) : null}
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
  of: { color: colors.textMuted, fontSize: 12 },
  percentDone: { color: colors.ok },
  paused: { color: colors.textMuted, fontSize: 12, lineHeight: 17, textAlign: "center" },
  error: { color: colors.danger, fontSize: 12 },
});
