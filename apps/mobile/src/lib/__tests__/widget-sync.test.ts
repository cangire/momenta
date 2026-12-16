import type { LibraryItem } from "@momenta/shared";

import type { CalendarEvent } from "@/lib/calendar";
import { t } from "@/lib/i18n";
import { buildWidgetProps, syncWidget, widgetAvailable } from "@/lib/widget-sync";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/library", () => ({ listInProgress: jest.fn() }));
jest.mock("@/lib/calendar", () => ({ ...jest.requireActual("@/lib/calendar"), getMyCalendar: jest.fn() }));

const item = (id: string, type: LibraryItem["media"]["type"], p: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    status: "in_progress",
    rating: null,
    updatedAt: "2026-12-10",
    owned: false,
    ownedPlatform: null,
    playtimeMinutes: null,
    source: "manual",
    progress: null,
    media: { id, type, title: `Başlık ${id}`, originalTitle: null, year: null, posterUrl: null, genres: [] },
    track: null,
    ...p,
  }) as LibraryItem;

const event = (mediaId: string, date: string): CalendarEvent => ({
  mediaId,
  type: "tv",
  title: `Dizi ${mediaId}`,
  posterUrl: null,
  status: "in_progress",
  kind: "episode",
  date,
  label: "",
  approximate: false,
  cadence: null,
});

describe("buildWidgetProps", () => {
  const now = new Date(2026, 11, 16, 1, 30); // gece yarısından sonra: yerel gün 16 Aralık

  it("dizide ilerleme, filmde tür yazar; en fazla 5", () => {
    const props = buildWidgetProps(
      [
        item("a", "tv", {
          progress: { season: 2, episode: 5 },
          track: { seasonEpisodes: [10, 10], readTotal: null, ongoing: false, videoSeries: false },
        }),
        item("b", "movie"),
        ...["c", "d", "e", "f"].map((id) => item(id, "game")),
      ],
      [],
      now,
    );
    expect(props.signedIn).toBe(true);
    expect(props.current).toHaveLength(5);
    expect(props.current[0]).toEqual({
      id: "a",
      title: "Başlık a",
      detail: t("libraryPoster.progress", { season: 2, episode: 5 }),
    });
    expect(props.current[1].detail).toBe("Film");
    expect(props.strings.current).toBe(t("common.widget.current"));
  });

  it("yaklaşanlar: bugünden itibaren, tarihe göre, içerik başına bir, en fazla 3", () => {
    const props = buildWidgetProps(
      [],
      [
        event("x", "2026-12-20"),
        event("old", "2026-12-15"),
        event("y", "2026-12-16"),
        event("y", "2026-12-17"),
        event("z", "2026-12-18"),
        event("w", "2026-12-30"),
      ],
      now,
    );
    expect(props.upcoming.map((u) => u.title)).toEqual(["Dizi y", "Dizi z", "Dizi x"]);
    expect(props.upcoming[0].detail).toBe(t("calendar.today"));
  });
});

it("widget modülü yoksa (eski derleme, web, test) hiçbir şey yapmaz", async () => {
  expect(widgetAvailable).toBe(false);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { listInProgress } = require("@/lib/library");
  await syncWidget("me", true);
  expect(listInProgress).not.toHaveBeenCalled();
});
