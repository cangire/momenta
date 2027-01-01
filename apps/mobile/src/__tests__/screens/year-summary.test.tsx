import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform, Share } from "react-native";

import YearSummaryScreen from "@/app/(app)/year-summary";
import { getMyGroups, sendGroupMessage, type GroupSummary } from "@/lib/groups";
import { listMutuals, sendMessage, startChat } from "@/lib/social";
import { t } from "@/lib/i18n";
import { setOwnTheme } from "@/lib/own-season";
import { listFinishedIn } from "@/lib/library";
import { getLikedLists } from "@/lib/lists";
import { getYearSummary, type YearSummary } from "@/lib/year-summary";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ year: "2026" }),
  router: {
    get push() {
      return mockPush;
    },
  },
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/lib/social", () => ({
  getThreads: jest.fn(() => Promise.resolve([])),
  listMutuals: jest.fn(() => Promise.resolve([])),
  sendMessage: jest.fn(() => Promise.resolve({})),
  startChat: jest.fn(() => Promise.resolve("r1")),
}));
jest.mock("@/lib/groups", () => ({ getMyGroups: jest.fn(), sendGroupMessage: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/library", () => ({ listFinishedIn: jest.fn(() => Promise.resolve([])) }));
jest.mock("@/lib/lists", () => ({ getLikedLists: jest.fn(() => Promise.resolve([])) }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/usage", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/snapshot", () => ({ snapshotAvailable: false, captureView: jest.fn() }));
jest.mock("@/lib/year-summary", () => ({ ...jest.requireActual("@/lib/year-summary"), getYearSummary: jest.fn() }));

const sample: YearSummary = {
  year: 2026,
  total: 3,
  minutes: 1500,
  avg_rating: 8.5,
  by_type: [
    { type: "movie", count: 2, minutes: 220 },
    { type: "game", count: 1, minutes: 1280 },
  ],
  top_genres: [{ genre: "Drama", count: 2 }],
  top_rated: [{ id: "m1", type: "movie", title: "Dune", poster_url: null, rating: 9 }],
  months: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2, 0],
  first: { id: "m1", type: "movie", title: "Dune", poster_url: null, at: "2026-03-01" },
  last: { id: "g1", type: "game", title: "Hades", poster_url: null, at: "2026-11-20" },
  reviews: 4,
  lists: 1,
};

beforeEach(() => jest.clearAllMocks());

it("yılın sayılarını, favorileri ve ilk / son bitirileni gösterir", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.finished", { count: 3 }))).toBeTruthy());
  expect(getYearSummary).toHaveBeenCalledWith(2026);
  expect(screen.getByText(t("yearSummary.hours", { hours: "25" }))).toBeTruthy();
  expect(screen.getByText(t("yearSummary.first"))).toBeTruthy();
  expect(screen.getAllByText("Hades").length).toBeGreaterThan(0);
  expect(screen.getByText("★ 9")).toBeTruthy();
  // Liste boş gelse de tür sayıları yazar.
  expect(screen.getByText(`2 ${t("stats.shared.movie")}`)).toBeTruthy();
  // Paylaşılan kartta afiş yok, favoriler başlık olarak.
  expect(screen.getByText(t("yearSummary.cardFavs"))).toBeTruthy();
  expect(screen.getByText("1. Dune")).toBeTruthy();
});

it("görsel çekilemiyorsa özeti metin olarak paylaşır", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  Platform.OS = "android";
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.share"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("yearSummary.share")));
  await waitFor(() => expect(share).toHaveBeenCalled());
  expect((share.mock.calls[0][0] as { message: string }).message).toContain("mymomenta.app");
  Platform.OS = "ios";
  share.mockRestore();
});

it("o yıl bir şey bitirilmediyse boş durum ve zevk seçimi", async () => {
  jest.mocked(getYearSummary).mockResolvedValue({ ...sample, total: 0 });
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.empty", { year: 2026 }))).toBeTruthy());
  expect(screen.getByText(t("library.startTaste"))).toBeTruthy();
});

it("yüklenemezse hata metni", async () => {
  jest.mocked(getYearSummary).mockRejectedValue(new Error("ağ"));
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.loadFailed"))).toBeTruthy());
});

it("akışta paylaş: gönderi ekranı özet metniyle (uygulama içi) açılır", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.postToFeed"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("yearSummary.postToFeed")));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/post-new", params: { body: expect.any(String) } });
  const body = mockPush.mock.calls[0][0].params.body as string;
  expect(body).toContain("2 film izledim");
  expect(body).not.toContain("mymomenta.app");
});

it("sohbete gönder: sohbet seçilince özet mesaj olarak gider", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  jest
    .mocked(getMyGroups)
    .mockResolvedValue([{ id: "g1", name: "Ayşe", memberCount: 2, updatedAt: "2026-12-01" } as GroupSummary]);
  jest.mocked(sendGroupMessage).mockResolvedValue({} as never);
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.sendToChat"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("yearSummary.sendToChat")));
  await waitFor(() => expect(screen.getByText("Ayşe")).toBeTruthy());
  await fireEvent.press(screen.getByText("Ayşe"));
  await waitFor(() => expect(sendGroupMessage).toHaveBeenCalledWith("g1", expect.stringContaining("izledim"), false));
});

it("özet kişiye de gider: sohbeti yoksa açılır", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  jest.mocked(getMyGroups).mockResolvedValue([]);
  jest
    .mocked(listMutuals)
    .mockResolvedValueOnce([{ id: "u2", username: "mert", displayName: "Mert", avatarUrl: null }]);
  await render(<YearSummaryScreen />);
  await fireEvent.press(await screen.findByText(t("yearSummary.sendToChat")));
  await fireEvent.press(await screen.findByText("Mert"));
  expect(startChat).toHaveBeenCalledWith("u2");
  await waitFor(() => expect(sendMessage).toHaveBeenCalledWith("me", "r1", expect.stringContaining("izledim")));
});

it("yazacak kimse yoksa söyler, yeni grup kurmaya yönlendirir", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  jest.mocked(getMyGroups).mockResolvedValue([]);
  await render(<YearSummaryScreen />);
  await fireEvent.press(await screen.findByText(t("yearSummary.sendToChat")));
  expect(await screen.findByText(t("chatPicker.empty"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("groupsList.newGroup")));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/group-new"));
});

it("neler bitirildiği: türe göre seçim, ayların kapağı ve yıldan kalanlar", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  const entry = (id: string, type: string, title: string, more: object) => ({
    status: "completed",
    rating: null,
    playtimeMinutes: null,
    media: { id, type, title, posterUrl: null, year: 2020 },
    ...more,
  });
  jest
    .mocked(listFinishedIn)
    .mockResolvedValueOnce([
      entry("g1", "game", "Hades", { updatedAt: "2026-11-20T10:00:00Z", playtimeMinutes: 1280 }),
      entry("m1", "movie", "Dune", { updatedAt: "2026-03-01T10:00:00Z", rating: 9 }),
      entry("m2", "movie", "Kötü Film", { updatedAt: "2026-03-05T10:00:00Z", rating: 3 }),
    ] as never);
  await render(<YearSummaryScreen />);
  expect(await screen.findByText(t("yearSummary.typeBest", { type: "Film" }))).toBeTruthy();
  expect(listFinishedIn).toHaveBeenCalledWith("me", 2026);
  expect(screen.getByText(t("yearSummary.playedHours", { hours: "21" }))).toBeTruthy();
  expect(screen.getByText(t("yearSummary.letdown"))).toBeTruthy();
  expect(screen.getByLabelText(/Mart: Dune/)).toBeTruthy();
  expect(screen.queryByText(t("yearSummary.oldest"))).toBeNull();
  // Hades zaten "en çok oynadığın"; "son bitirdiğin" olarak tekrar yazılmaz.
  expect(screen.queryByText(t("yearSummary.last"))).toBeNull();
  // Aylar Ocak ile başlar, Aralık ile biter.
  expect(screen.getByText("Ocak")).toBeTruthy();
  expect(screen.getByText("Aralık")).toBeTruthy();
});

it("içerikler gelmezse özet sayılarla açılır", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  jest.mocked(listFinishedIn).mockRejectedValueOnce(new Error("ağ"));
  await render(<YearSummaryScreen />);
  expect(await screen.findByText(t("yearSummary.first"))).toBeTruthy();
  expect(screen.queryByText(t("yearSummary.loadFailed"))).toBeNull();
});

it("yılın beğenilen listeleri puanı ya da beğenisiyle görünür", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  jest.mocked(getLikedLists).mockResolvedValueOnce([
    { id: "l1", title: "Yaz şarkıları", owner: "Ayşe", rating: 9, itemCount: 12, covers: [] },
    { id: "l2", title: "Yol filmleri", owner: "Mert", rating: null, itemCount: 5, covers: [] },
  ]);
  await render(<YearSummaryScreen />);
  expect(await screen.findByText("Yaz şarkıları")).toBeTruthy();
  expect(getLikedLists).toHaveBeenCalledWith(2026);
  expect(screen.getByText(`${t("list.itemCount", { count: 12 })} · ★ 9`)).toBeTruthy();
  expect(screen.getByText(`${t("list.itemCount", { count: 5 })} · ♥ ${t("list.liked")}`)).toBeTruthy();
});

it("destekçinin yıl kartı seçtiği mevsimle süslenir, temasızda sade kalır", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  setOwnTheme("me", "summer");
  const themed = await render(<YearSummaryScreen />);
  await screen.findByTestId("year-card");
  expect(screen.getByTestId("sparks-summer", { includeHiddenElements: true })).toBeTruthy();
  await themed.unmount();
  setOwnTheme("me", "off");
  await render(<YearSummaryScreen />);
  await screen.findByTestId("year-card");
  expect(screen.queryByTestId(/sparks/, { includeHiddenElements: true })).toBeNull();
  setOwnTheme(null, null);
});
