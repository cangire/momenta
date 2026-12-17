import type { LibraryItem } from "@momenta/shared";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { LibraryPoster } from "@/components/library-poster";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } } }) }));
jest.mock("@/lib/library", () => ({ saveProgress: jest.fn() }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));

const item = (over: Partial<LibraryItem>): LibraryItem =>
  ({
    status: "in_progress",
    rating: null,
    progress: { season: 1, episode: 3 },
    playtimeMinutes: null,
    source: "manual",
    track: { seasonEpisodes: [10], readTotal: null, ongoing: false, videoSeries: false },
    ...over,
    media: { id: "m1", type: "tv", title: "Gibi", posterUrl: null, originalTitle: null, ...over.media },
  }) as unknown as LibraryItem;

const minHeightOf = (title: string) =>
  StyleSheet.flatten(screen.getAllByText(title).find((n) => n.props.numberOfLines === 2)!.props.style).minHeight;

it("bölüm düğmeli kartta başlık iki satır yer kaplar: − / + yan kartlarla aynı hizada", async () => {
  await render(<LibraryPoster item={item({})} width={110} onProgress={jest.fn()} />);
  expect(minHeightOf("Gibi")).toBe(34);
});

it("düğmesiz kartta boşluk yok: tür etiketi başlığın hemen altında", async () => {
  await render(
    <LibraryPoster
      item={item({ media: { id: "g1", type: "game", title: "Dota 2" } as LibraryItem["media"] })}
      width={110}
      onProgress={jest.fn()}
    />,
  );
  expect(minHeightOf("Dota 2")).toBeUndefined();
});

it("hiç başlanmamış dizide ortada belirsiz 'Başla' yerine tek düğme: 1. bölümü işaretler", async () => {
  const { saveProgress } = jest.requireMock("@/lib/library") as { saveProgress: jest.Mock };
  saveProgress.mockResolvedValue(undefined);
  const onProgress = jest.fn();
  await render(<LibraryPoster item={item({ progress: null })} width={110} onProgress={onProgress} />);
  expect(screen.queryByText(t("libraryPoster.notStarted"))).toBeNull();
  expect(screen.queryByLabelText(t("libraryPoster.stepBack"))).toBeNull();
  await act(async () => fireEvent.press(screen.getByText(t("libraryPoster.firstEpisode"))));
  expect(saveProgress).toHaveBeenCalledWith("u1", "m1", expect.objectContaining({ season: 1, episode: 1 }), undefined);
  expect(onProgress).toHaveBeenCalledWith(expect.anything(), { season: 1, episode: 1 }, false);
});

it("okunan türde düğme metni türüne göre (manga: 1. bölümü okudum)", async () => {
  await render(
    <LibraryPoster
      item={item({
        progress: null,
        track: { seasonEpisodes: null, readTotal: 100, ongoing: false, videoSeries: false },
        media: { id: "k1", type: "manga", title: "Berserk" } as LibraryItem["media"],
      })}
      width={110}
      onProgress={jest.fn()}
    />,
  );
  expect(screen.getByText(t("libraryPoster.firstChapter"))).toBeTruthy();
});

it("podcastte ilk düğme: 1. bölümü dinledim", async () => {
  await render(
    <LibraryPoster
      item={item({
        progress: null,
        track: { seasonEpisodes: null, readTotal: null, ongoing: false, videoSeries: false },
        media: { id: "p1", type: "podcast", title: "Rabarba" } as LibraryItem["media"],
      })}
      width={110}
      onProgress={jest.fn()}
    />,
  );
  expect(screen.getByText(t("libraryPoster.firstPodcast"))).toBeTruthy();
});

it("izleme platformu kartta kısa adıyla rozet olarak görünür", async () => {
  await render(
    <LibraryPoster
      item={item({
        watchProvider: "Amazon Prime Video",
        media: { id: "m9", type: "tv", title: "X" } as LibraryItem["media"],
      })}
      width={110}
    />,
  );
  expect(screen.getByText("Prime Video")).toBeTruthy();
});

it("düğmeli kartta kare kapak (podcast) bulanık arka planlı 2:3 çerçevede; düğmesiz kartta ve dizide çerçeve yok", async () => {
  const podcast = item({
    progress: null,
    track: { seasonEpisodes: null, readTotal: null, ongoing: false, videoSeries: false },
    media: { id: "p1", type: "podcast", title: "Rabarba", posterUrl: "https://x/p.jpg" } as LibraryItem["media"],
  });
  const { rerender } = await render(<LibraryPoster item={podcast} width={110} onProgress={jest.fn()} />);
  expect(screen.getByTestId("square-backdrop")).toBeTruthy();
  expect(screen.queryByTestId("square-spacer")).toBeNull();

  await rerender(<LibraryPoster item={podcast} width={110} />);
  expect(screen.queryByTestId("square-backdrop")).toBeNull();

  await rerender(
    <LibraryPoster
      item={item({
        media: { id: "m1", type: "tv", title: "Gibi", posterUrl: "https://x/t.jpg" } as LibraryItem["media"],
      })}
      width={110}
      onProgress={jest.fn()}
    />,
  );
  expect(screen.queryByTestId("square-backdrop")).toBeNull();
});
