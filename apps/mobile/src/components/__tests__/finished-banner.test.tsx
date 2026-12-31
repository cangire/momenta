import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { FinishedBanner } from "@/components/finished-banner";
import { colors } from "@/constants/colors";
import { setMomoHidden } from "@/lib/momo";
import { loadOwnTheme, setOwnTheme } from "@/lib/own-season";
import { SEASONS } from "@/lib/supporter-theme";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const box = () => StyleSheet.flatten(screen.getByTestId("finished-banner").props.style);

beforeEach(() => {
  mockDb.reset();
  setOwnTheme(null, null);
});

it("destekçi değilse kutu yeşil kalır, tema sorulmaz", async () => {
  await loadOwnTheme("u", false);
  await render(<FinishedBanner title="İzledin" pop />);
  expect(box().borderColor).toBe(colors.ok);
  expect(screen.queryByTestId(/sparks/)).toBeNull();
  expect(mockDb.count("from:profiles")).toBe(0);
});

it("destekçide seçtiği mevsimin rengi ve emojileri gelir, tema değişince kutu da değişir", async () => {
  mockDb.respond("from:profiles", { data: { supporter_theme: "winter" } });
  await loadOwnTheme("u", true);
  await render(<FinishedBanner title="İzledin" />);
  expect(box().borderColor).toBe(SEASONS.winter.line);
  expect(screen.getByTestId("sparks-winter", { includeHiddenElements: true })).toBeTruthy();
  await act(async () => setOwnTheme("u", "autumn"));
  expect(screen.getByTestId("sparks-autumn", { includeHiddenElements: true })).toBeTruthy();
  await act(async () => setOwnTheme("u", "off"));
  expect(box().borderColor).toBe(colors.ok);
});

it("okuma sürerken hesap değişirse eski hesabın teması uygulanmaz", async () => {
  mockDb.respond("from:profiles", { data: { supporter_theme: "winter" } });
  const slow = loadOwnTheme("eski", true);
  await loadOwnTheme("yeni", false);
  await slow;
  await render(<FinishedBanner title="İzledin" />);
  expect(box().borderColor).toBe(colors.ok);
});

it("Momo yalnızca az önce bitirilince sevinir; kapatıldıysa hiç görünmez", async () => {
  const cat = () => screen.queryByTestId("momo-happy", { includeHiddenElements: true });
  await setMomoHidden(false);
  await render(<FinishedBanner title="İzledin" />);
  expect(cat()).toBeNull();
  await screen.rerender(<FinishedBanner title="İzledin" pop type="book" />);
  expect(cat()).toBeTruthy();
  expect(screen.getByTestId("momo-gear-reading", { includeHiddenElements: true })).toBeTruthy();
  await act(async () => setMomoHidden(true));
  expect(cat()).toBeNull();
});
