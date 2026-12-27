import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform, Share } from "react-native";

import YearSummaryScreen from "@/app/(app)/year-summary";
import { getMyGroups, sendGroupMessage, type GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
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
jest.mock("@/lib/groups", () => ({ getMyGroups: jest.fn(), sendGroupMessage: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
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
  expect(screen.getByText(t("yearSummary.busiest", { month: "Kasım", count: 2 }))).toBeTruthy();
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
  jest.mocked(getMyGroups).mockResolvedValue([{ id: "g1", name: "Ayşe", memberCount: 2 } as GroupSummary]);
  jest.mocked(sendGroupMessage).mockResolvedValue({} as never);
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.sendToChat"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("yearSummary.sendToChat")));
  await waitFor(() => expect(screen.getByText("Ayşe")).toBeTruthy());
  await fireEvent.press(screen.getByText("Ayşe"));
  await waitFor(() => expect(sendGroupMessage).toHaveBeenCalledWith("g1", expect.stringContaining("izledim"), false));
});

it("hiç sohbet yoksa yeni sohbet başlatmaya yönlendirir", async () => {
  jest.mocked(getYearSummary).mockResolvedValue(sample);
  jest.mocked(getMyGroups).mockResolvedValue([]);
  await render(<YearSummaryScreen />);
  await waitFor(() => expect(screen.getByText(t("yearSummary.sendToChat"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("yearSummary.sendToChat")));
  await waitFor(() => expect(screen.getByText(t("yearSummary.noChats"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("yearSummary.newChat")));
  expect(mockPush).toHaveBeenCalledWith("/group-new");
});
