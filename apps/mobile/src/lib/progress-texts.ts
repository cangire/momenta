import type { MediaType } from "@momenta/shared";

import { t, type TKey } from "@/lib/i18n";

/** İlerlemenin birimi: dizide bölüm, mangada bölüm (chapter), novelde cilt, çizgi romanda sayı, YouTube serisinde video. */
export type ProgressUnit = "episode" | "chapter" | "volume" | "issue" | "video";

export const progressUnit = (type: MediaType): ProgressUnit =>
  type === "youtube"
    ? "video"
    : type === "tv" || type === "anime"
      ? "episode"
      : type === "novel"
        ? "volume"
        : type === "comic"
          ? "issue"
          : "chapter";

/** İlerleme kartının birime göre değişen metinleri. */
export function progressTexts(unit: ProgressUnit) {
  const watch = unit === "episode" || unit === "video";
  const all: Record<ProgressUnit, Record<"n" | "of" | "first" | "next" | "label", TKey>> = {
    episode: {
      n: "episodeProgress.episodeN",
      of: "episodeProgress.ofEpisodes",
      first: "episodeProgress.watchedFirst",
      next: "episodeProgress.watchedNext",
      label: "episodeProgress.jumpUnit.episode",
    },
    chapter: {
      n: "episodeProgress.chapterN",
      of: "episodeProgress.ofChapters",
      first: "episodeProgress.readFirstChapter",
      next: "episodeProgress.readNextChapter",
      label: "episodeProgress.jumpUnit.episode",
    },
    volume: {
      n: "episodeProgress.volumeN",
      of: "episodeProgress.ofVolumes",
      first: "episodeProgress.readFirstVolume",
      next: "episodeProgress.readNextVolume",
      label: "episodeProgress.jumpUnit.volume",
    },
    issue: {
      n: "episodeProgress.issueN",
      of: "episodeProgress.ofIssues",
      first: "episodeProgress.readFirstIssue",
      next: "episodeProgress.readNextIssue",
      label: "episodeProgress.jumpUnit.issue",
    },
    video: {
      n: "episodeProgress.videoN",
      of: "episodeProgress.ofVideos",
      first: "episodeProgress.watchedFirstVideo",
      next: "episodeProgress.watchedNextVideo",
      label: "episodeProgress.jumpUnit.video",
    },
  };
  const own = all[unit];
  return {
    /** "5. bölüm" */
    unitN: (n: number) => t(own.n, { n }),
    /** "/ 24 bölüm" */
    of: (count: number) => t(own.of, { count }),
    first: t(own.first),
    next: t(own.next),
    label: t(own.label),
    upToHere: t(watch ? "episodeProgress.jumpWatched" : "episodeProgress.jumpRead"),
    again: t(watch ? "episodeProgress.rewatchAsk" : "episodeProgress.rereadAsk"),
  };
}
