import type { SearchResult } from "@momenta/shared";
import { render, screen } from "@testing-library/react-native";

import { MediaRow } from "@/components/media-row";

jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));

const item = (over: Partial<SearchResult>): SearchResult =>
  ({
    id: "x",
    type: "music",
    title: "Albüm",
    originalTitle: null,
    year: 2024,
    posterUrl: null,
    genres: [],
    ...over,
  }) as SearchResult;

describe("MediaRow puanı", () => {
  it("Momenta puanı etiketle gösterilir", async () => {
    await render(<MediaRow item={item({ voteAverage: 8.7, voteCount: 6, ratingSource: "momenta" })} />);
    expect(screen.getByText(/★ 8\.7/)).toBeTruthy();
    expect(screen.getByText(/Momenta/)).toBeTruthy();
  });

  it("kaynağın puanı etiketsiz", async () => {
    await render(<MediaRow item={item({ type: "movie", voteAverage: 7.9, voteCount: 900 })} />);
    expect(screen.getByText(/★ 7\.9/)).toBeTruthy();
    expect(screen.queryByText(/Momenta/)).toBeNull();
  });

  it("puan yoksa yıldız yok", async () => {
    await render(<MediaRow item={item({})} />);
    expect(screen.queryByText(/★/)).toBeNull();
  });

  it("makalede atıf sayısı gösterilir", async () => {
    await render(<MediaRow item={item({ type: "article", citations: 1234 })} />);
    expect(screen.getByText(/atıf/)).toBeTruthy();
  });

  it("oyunda Steam olumlu oranı gösterilir", async () => {
    await render(<MediaRow item={item({ type: "game", steamPositive: 93 })} />);
    expect(screen.getByText(/Steam %93/)).toBeTruthy();
  });

  it("oran yoksa Steam yazmaz", async () => {
    await render(<MediaRow item={item({ type: "game", steamPositive: null })} />);
    expect(screen.queryByText(/Steam/)).toBeNull();
  });
});
