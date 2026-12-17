import type { LibraryItem } from "@momenta/shared";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { LibraryPoster } from "@/components/library-poster";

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
