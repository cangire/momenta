import type { MediaDetail } from "@momenta/shared";
import { act, render, screen, waitFor } from "@testing-library/react-native";

import MediaDetailScreen from "@/app/(app)/media/[id]";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  useLocalSearchParams: () => ({ id: "m1" }),
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
// Alt bölümler kendi testlerinde: burada yalnızca ekrana doğru verilerle konduklarını görüyoruz.
const mockLibraryControls = jest.fn((_props: Record<string, unknown>) => null);
jest.mock("@/components/library-controls", () => ({
  LibraryControls: (p: Record<string, unknown>) => mockLibraryControls(p),
}));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/music-tracks", () => ({ MusicTracks: () => null }));
jest.mock("@/components/podcast-episodes", () => ({ PodcastEpisodes: () => null }));
jest.mock("@/components/add-to-list-button", () => ({ AddToListButton: () => null }));
jest.mock("@/components/episode-progress", () => ({ EpisodeProgress: () => null }));
jest.mock("@/components/recommend-button", () => ({ RecommendButton: () => null }));
jest.mock("@/components/book-stores", () => ({ BookStores: () => null }));
jest.mock("@/components/memes-section", () => ({ MemesSection: () => null }));
jest.mock("@/components/reviews-section", () => ({ ReviewsSection: () => null }));
jest.mock("@/components/store-prices", () => ({ StorePrices: () => null }));
jest.mock("@/components/not-suggested-button", () => ({ NotSuggestedButton: () => null }));
jest.mock("@/components/fallback-cover", () => ({ FallbackCover: () => null }));
jest.mock("@/components/youtube-section", () => ({ YoutubeSection: () => null }));
jest.mock("@/lib/title-memes-pref", () => ({ useHideTitleMemes: () => true }));

// Atıf cümlenin başında büyük harfle başlar: büyük/küçük harf duyarsız ve düzenli ifade karakterleri kaçışlı.
const has = (s: string) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

const detail = (p: Partial<MediaDetail> = {}) =>
  ({
    id: "m1",
    type: "movie",
    title: "Dune",
    originalTitle: null,
    year: 2021,
    posterUrl: null,
    backdropUrl: null,
    genres: [],
    overview: null,
    runtimeMinutes: 155,
    voteAverage: 8.04,
    cast: [],
    availability: [],
    sources: [],
    ...p,
  }) as MediaDetail;

beforeEach(() => {
  mockDb.reset();
  mockLibraryControls.mockClear();
});

it("yüklenemezse hata mesajı", async () => {
  mockDb.respond("fn:media-detail", { error: { message: "500" } });
  await render(<MediaDetailScreen />);
  await waitFor(() => expect(screen.getByText(t("mediaDetail.loadFailed"))).toBeTruthy());
  expect(mockDb.call("fn:media-detail").first("invoke")).toEqual({ body: { id: "m1" } });
});

it("başlık, tür · yıl · süre satırı, puan; kütüphane düğmeleri doğru içerikle", async () => {
  mockDb.respond("fn:media-detail", { data: detail() });
  await render(<MediaDetailScreen />);
  await waitFor(() => expect(screen.getByText("Dune")).toBeTruthy());
  expect(
    screen.getByText(`${mediaTypeLabels().movie} · 2021 · ${t("mediaDetail.hoursMinutes", { h: 2, m: 35 })}`),
  ).toBeTruthy();
  expect(screen.getByText("★ 8.0")).toBeTruthy();
  expect(mockLibraryControls).toHaveBeenLastCalledWith(
    expect.objectContaining({ mediaId: "m1", type: "movie", title: "Dune" }),
  );
});

it("Steam inceleme oranı ve Momenta puanı gösterilir", async () => {
  mockDb.respond("fn:media-detail", {
    data: detail({
      type: "game",
      runtimeMinutes: null,
      steamReviews: { positivePct: 93, total: 175378 },
      momentaRating: { rating: 8.6, votes: 12 },
    } as Partial<MediaDetail>),
  });
  await render(<MediaDetailScreen />);
  await waitFor(() =>
    expect(screen.getByText(t("mediaDetail.steamReviews", { pct: 93, count: "175.378" }))).toBeTruthy(),
  );
  expect(screen.getByText(t("mediaDetail.momentaRating", { rating: "8.6", votes: "12" }))).toBeTruthy();
});

it("kaynak atfı: TMDB kullanıldıysa TMDB notu da eklenir (lisans şartı)", async () => {
  mockDb.respond("fn:media-detail", { data: detail({ sources: ["tmdb", "justwatch"] }) });
  await render(<MediaDetailScreen />);
  await waitFor(() => expect(screen.getByText(has(t("mediaDetail.attribution.tmdbNotice").slice(0, 30)))).toBeTruthy());
  const text = screen.getByText(has(t("mediaDetail.attribution.justwatch"))).props.children as string;
  expect(text).toContain(t("mediaDetail.attribution.tmdb"));
});

it("TMDB kullanılmadıysa TMDB notu yok", async () => {
  mockDb.respond("fn:media-detail", { data: detail({ type: "game", sources: ["igdb"] }) });
  await render(<MediaDetailScreen />);
  await waitFor(() => expect(screen.getByText(has(t("mediaDetail.attribution.igdb")))).toBeTruthy());
  expect(screen.queryByText(has(t("mediaDetail.attribution.tmdbNotice").slice(0, 30)))).toBeNull();
});

describe("arkada tazelenen bilgi", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const wait = () => act(async () => jest.advanceTimersByTime(5000));

  it("eldeki hemen görünür, yenisi gelince yerine geçer", async () => {
    mockDb.respond("fn:media-detail", { data: detail({ refreshing: true }) });
    await render(<MediaDetailScreen />);
    await act(async () => {});
    expect(screen.getByText("Dune")).toBeTruthy();
    mockDb.respond("fn:media-detail", { data: detail({ title: "Dune (yeni)" }) });
    await wait();
    expect(screen.getByText("Dune (yeni)")).toBeTruthy();
  });

  it("yenisi alınamazsa eldeki kalır", async () => {
    mockDb.respond("fn:media-detail", { data: detail({ refreshing: true }) });
    await render(<MediaDetailScreen />);
    await act(async () => {});
    mockDb.respond("fn:media-detail", { error: { message: "500" } });
    await wait();
    expect(screen.getByText("Dune")).toBeTruthy();
    expect(screen.queryByText(t("mediaDetail.loadFailed"))).toBeNull();
  });
});
