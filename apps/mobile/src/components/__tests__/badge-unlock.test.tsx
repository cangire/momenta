import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { BadgeUnlock } from "@/components/badge-unlock";
import { BadgesSection } from "@/components/badges-section";
import { emitFinished } from "@/lib/finished-event";
import { t } from "@/lib/i18n";
import { getLibraryStats, type LibraryStatRow } from "@/lib/profile";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock("@/lib/haptics", () => ({ success: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/profile", () => ({ getLibraryStats: jest.fn() }));

const books = (items: number) =>
  [{ type: "book", status: "completed", items, owned: false, playtime_minutes: 0 }] as unknown as LibraryStatRow[];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

it("20. kitap bitince kart çıkar, dokununca rozetlere gider", async () => {
  jest.mocked(getLibraryStats).mockResolvedValueOnce(books(19)).mockResolvedValueOnce(books(20));
  await render(<BadgeUnlock userId="u" />);
  await waitFor(async () => expect(await AsyncStorage.getItem("momenta.badges:u")).toContain("book:5"));
  expect(screen.queryByTestId("badge-unlock")).toBeNull();
  await act(async () => emitFinished());
  await fireEvent.press(await screen.findByText("📚"));
  expect(mockPush).toHaveBeenCalledWith("/badges");
  expect(screen.queryByTestId("badge-unlock")).toBeNull();
});

it("başkasının profilinde rozet yoksa bölüm yok, kendi profilinde kısa açıklama var", async () => {
  await render(<BadgesSection stats={books(1)} />);
  expect(screen.queryByTestId("badges-section")).toBeNull();
  await render(<BadgesSection stats={books(1)} own />);
  expect(screen.getByText(t("badges.empty"))).toBeTruthy();
  await render(<BadgesSection stats={books(50)} />);
  expect(screen.getByText("🦉")).toBeTruthy();
});
