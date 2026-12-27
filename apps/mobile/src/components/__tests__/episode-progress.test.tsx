import type { LibraryEntry } from "@momenta/shared";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { EpisodeProgress } from "@/components/episode-progress";
import { t } from "@/lib/i18n";
import { getLibraryEntry, saveProgress } from "@/lib/library";

jest.mock("@/components/episode-talk-link", () => ({ EpisodeTalkLink: () => null }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/library", () => ({ getLibraryEntry: jest.fn(), saveProgress: jest.fn(() => Promise.resolve()) }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));

const place = (season: number, episode: number) =>
  `${t("episodeProgress.seasonN", { n: season })} ${t("episodeProgress.episodeN", { n: episode })}`;
const catchUp = t("episodeProgress.catchUp", { at: place(2, 9) });

async function open(
  entry: Partial<LibraryEntry> | null,
  props: Partial<React.ComponentProps<typeof EpisodeProgress>> = {},
) {
  jest.mocked(getLibraryEntry).mockResolvedValue(entry as LibraryEntry | null);
  await render(
    <EpisodeProgress
      mediaId="m"
      type="tv"
      seasonEpisodes={[10, 10]}
      lastAired={{ season: 2, episode: 9 }}
      {...props}
    />,
  );
  await act(async () => {});
}
const press = async (text: string) => {
  await fireEvent.press(screen.getByText(text));
  await act(async () => {});
};

beforeEach(() => jest.clearAllMocks());

it("Güncele gel yayınlanan son bölüme götürür; geri al eski yere döndürür", async () => {
  await open({ status: "in_progress", progress: { season: 1, episode: 4 } });
  await press(catchUp);
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 9 }, undefined);
  expect(screen.queryByText(catchUp)).toBeNull();
  await press(t("episodeProgress.undoCatchUp", { at: place(1, 4) }));
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 4 }, "in_progress");
  expect(screen.getByText(catchUp)).toBeTruthy();
});

it("bitmiş dizide Hepsini izledim yazar ve bitirir; geri al durumu da geri getirir", async () => {
  await open({ status: "planned", progress: null }, { lastAired: { season: 2, episode: 10 } });
  await press(t("episodeProgress.watchedAll"));
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 10 }, "completed");
  await press(t("episodeProgress.undoCatchUp", { at: t("episodeProgress.notStarted") }));
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 0 }, "planned");
});

it("güncel olana, bitirdim deyip bölüm işaretlemeyene ve son bölümü bilinmeyene düğme çıkmaz", async () => {
  await open({ status: "in_progress", progress: { season: 2, episode: 9 } });
  expect(screen.queryByText(catchUp)).toBeNull();
  await screen.unmount();
  await open({ status: "completed", progress: null });
  expect(screen.queryByText(catchUp)).toBeNull();
  await screen.unmount();
  await open({ status: "in_progress", progress: { season: 1, episode: 4 } }, { lastAired: null });
  expect(screen.queryByText(catchUp)).toBeNull();
});

it("dizide de numara yazılabilir; bulunduğu sezonda kalır, sezonun bölüm sayısını aşmaz", async () => {
  await open({ status: "in_progress", progress: { season: 2, episode: 1 } });
  await press(`${t("episodeProgress.seasonN", { n: 2 })} · ${t("episodeProgress.episodeN", { n: 1 })}`);
  const input = screen.getByDisplayValue("1");
  await fireEvent.changeText(input, "7");
  await fireEvent(input, "blur");
  await act(async () => {});
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 7 }, undefined);
});

it("geride olana bildirimin neden gelmediği yazılır; güncele gelince kalkar", async () => {
  await open({ status: "in_progress", progress: { season: 1, episode: 4 } });
  expect(screen.getByText(t("episodeProgress.noticesPaused"))).toBeTruthy();
  await press(catchUp);
  expect(screen.queryByText(t("episodeProgress.noticesPaused"))).toBeNull();
});

it("az geride olana, bölüm işaretlemeyene ve tamamlanmış dizide not çıkmaz", async () => {
  const cases: [Partial<LibraryEntry>, number][] = [
    [{ status: "in_progress", progress: { season: 2, episode: 6 } }, 9],
    [{ status: "in_progress", progress: null }, 9],
    [{ status: "in_progress", progress: { season: 1, episode: 4 } }, 10],
  ];
  for (const [entry, episode] of cases) {
    await open(entry, { lastAired: { season: 2, episode } });
    expect(screen.queryByText(t("episodeProgress.noticesPaused"))).toBeNull();
    await screen.unmount();
  }
});
