import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { BadgeUnlock } from "@/components/badge-unlock";
import { BadgesSection } from "@/components/badges-section";
import { emitFinished } from "@/lib/finished-event";
import { t } from "@/lib/i18n";
import { badgesOf, getFinishesByYear, thisYear, type YearFinish } from "@/lib/badges";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  Link: ({ children }: { children: unknown }) => children,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (fn: () => void) => require("react").useEffect(fn, [fn]),
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock("@/lib/haptics", () => ({ success: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/badges", () => ({ ...jest.requireActual("@/lib/badges"), getFinishesByYear: jest.fn() }));

const emoji = (need: number, year = thisYear()) =>
  badgesOf([], year).find((b) => b.group === "book" && b.need === need)!.emoji;
const books = (items: number, year = thisYear()): YearFinish[] => [{ type: "book", items, year }];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

it("20. kitap bitince kart çıkar, dokununca rozetlere gider", async () => {
  jest.mocked(getFinishesByYear).mockResolvedValueOnce(books(19)).mockResolvedValueOnce(books(20));
  await render(<BadgeUnlock userId="u" />);
  await waitFor(async () => expect(await AsyncStorage.getItem("momenta.badges:u")).toContain(":book:5"));
  expect(screen.queryByTestId("badge-unlock")).toBeNull();
  await act(async () => emitFinished());
  await fireEvent.press(await screen.findByText(emoji(20)));
  expect(mockPush).toHaveBeenCalledWith("/badges");
  expect(screen.queryByTestId("badge-unlock")).toBeNull();
});

it("başkasının profilinde rozet yoksa bölüm yok, kendi profilinde kısa açıklama var", async () => {
  jest.mocked(getFinishesByYear).mockResolvedValueOnce(books(1));
  const other = await render(<BadgesSection userId="a" />);
  await waitFor(() => expect(getFinishesByYear).toHaveBeenCalled());
  expect(screen.queryByTestId("badges-section")).toBeNull();
  await other.unmount();
  jest.mocked(getFinishesByYear).mockResolvedValueOnce(books(1));
  await render(<BadgesSection userId="b" own />);
  expect(await screen.findByText(t("badges.empty"))).toBeTruthy();
});

it("bu yıl henüz rozet yoksa son rozetli yıl gösterilir", async () => {
  const last = thisYear() - 1;
  jest.mocked(getFinishesByYear).mockResolvedValueOnce([...books(1), ...books(50, last)]);
  await render(<BadgesSection userId="a" />);
  expect(await screen.findByText(t("badges.yearTitle", { year: last }))).toBeTruthy();
  expect(screen.getByText(emoji(40, last))).toBeTruthy();
});

it("destekçinin hiç rozeti yoksa da destekçi rozeti görünür", async () => {
  jest.mocked(getFinishesByYear).mockResolvedValueOnce([]);
  await render(<BadgesSection userId="a" supporter />);
  expect(await screen.findByText("💛")).toBeTruthy();
  expect(screen.queryByText(t("badges.empty"))).toBeNull();
});
