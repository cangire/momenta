import type { ListEntry, ListSummary } from "@momenta/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert } from "react-native";

import ListScreen from "@/app/(app)/list/[id]";
import { copyList, getList, getListExtras, rateList, type ListExtras } from "@/lib/lists";
import { t } from "@/lib/i18n";
import { addToPlanned } from "@/lib/library";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    router: { push: jest.fn() },
    useLocalSearchParams: () => ({ id: "l1" }),
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("@/lib/lists", () => ({
  copyList: jest.fn(),
  getList: jest.fn(),
  getListExtras: jest.fn(),
  rateList: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/library", () => ({ addToPlanned: jest.fn(() => Promise.resolve(2)) }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: jest.fn(), menu: null }) }));
jest.mock("@/components/media-row", () => ({ MediaRow: () => null }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/recommend-button", () => ({ RecommendButton: () => null }));
jest.mock("@/components/media-link-picker", () => ({ MediaSearchSheet: () => null }));
jest.mock("@/components/song-export-sheet", () => ({ SongExportSheet: () => null }));
jest.mock("@/components/song-paste-sheet", () => ({ SongPasteSheet: () => null }));
jest.mock("@/components/share-list-sheet", () => ({ ShareListSheet: () => null }));

const list = (owner: string): ListSummary => ({
  id: "l1",
  owner: { id: owner, username: owner, displayName: "Ayşe", avatarUrl: null },
  title: "Yaz şarkıları",
  description: null,
  isPublic: true,
  updatedAt: "2026-12-01",
  itemCount: 0,
  likeCount: 0,
  likedByMe: false,
  covers: [],
  types: [],
});
const none: ListExtras = { myRating: null, average: null, ratingCount: 0, myCopy: null, source: null };
const star = (rating: number) => t("ratingPicker.label", { rating });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getList).mockResolvedValue({ summary: list("a"), entries: [] });
  jest.mocked(getListExtras).mockResolvedValue(none);
});

it("başkasının listesi puanlanır; kaydedilemezse geri alınır", async () => {
  await render(<ListScreen />);
  await fireEvent.press(await screen.findByText(t("list.rate")));
  jest.mocked(getListExtras).mockResolvedValueOnce({ ...none, myRating: 8, average: 7.5, ratingCount: 4 });
  await fireEvent.press(screen.getByLabelText(star(8)));
  expect(rateList).toHaveBeenCalledWith("l1", 8);
  expect(await screen.findByText(t("list.rated", { rating: 8 }))).toBeTruthy();
  expect(screen.getByText(/\(4\)/)).toBeTruthy();

  jest.mocked(rateList).mockRejectedValueOnce(new Error("ağ"));
  await fireEvent.press(screen.getByLabelText(star(3)));
  expect(await screen.findByText(t("list.rateFailed"))).toBeTruthy();
  expect(screen.getByText(t("list.rated", { rating: 8 }))).toBeTruthy();
});

it("kendine aktarınca kopya açılır; olmazsa söyler", async () => {
  jest.mocked(copyList).mockRejectedValueOnce(new Error("ağ")).mockResolvedValueOnce("c1");
  await render(<ListScreen />);
  await fireEvent.press(await screen.findByText(t("list.copy")));
  expect(await screen.findByText(t("list.copyFailed"))).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("list.copy")));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: "/list/[id]", params: { id: "c1" } }));
  expect(screen.getByText(t("list.openCopy"))).toBeTruthy();
});

it("kendi listende puan ve aktarma yok, kopyaysa kaynağı yazar", async () => {
  jest.mocked(getList).mockResolvedValue({ summary: list("me"), entries: [] });
  jest.mocked(getListExtras).mockResolvedValue({ ...none, source: { id: "s1", title: "Yaz", owner: "Ayşe" } });
  await render(<ListScreen />);
  expect(await screen.findByText(t("list.copiedFrom", { owner: "Ayşe", title: "Yaz" }))).toBeTruthy();
  expect(screen.queryByText(t("list.rate"))).toBeNull();
  expect(screen.queryByText(t("list.copy"))).toBeNull();
});

it("ekler gelmese de liste açılır", async () => {
  jest.mocked(getListExtras).mockRejectedValue(new Error("yok"));
  await render(<ListScreen />);
  expect(await screen.findByText("Yaz şarkıları")).toBeTruthy();
  expect(screen.getByText(t("list.copy"))).toBeTruthy();
});

const entry = (id: string, type: string) => ({ media: { id, type, title: id }, note: null }) as unknown as ListEntry;

it.each([
  [["movie", "tv"], "İzleyeceğim"],
  [["book", "article"], "Okuyacağım"],
  [["movie", "book"], "Sonra"],
])("%s listesi onaydan sonra topluca “%s” olarak eklenir; şarkı yoksa müziğe aktarma yok", async (types, label) => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.mocked(getList).mockResolvedValue({ summary: list("a"), entries: types.map((x, i) => entry(`m${i}`, x)) });
  await render(<ListScreen />);
  await fireEvent.press(await screen.findByText(t("list.addAll", { status: label })));
  expect(addToPlanned).not.toHaveBeenCalled();
  await alert.mock.calls[0][2]?.[1].onPress?.();
  expect(addToPlanned).toHaveBeenCalledWith("me", ["m0", "m1"]);
  expect(alert).toHaveBeenLastCalledWith(t("search.pick.saved", { count: 2 }));
  expect(screen.queryByText(t("list.exportSongs"))).toBeNull();
});
