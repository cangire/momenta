import { act, render, screen } from "@testing-library/react-native";

import { AskDeniz } from "@/components/ask-deniz";
import { setDenizHidden } from "@/lib/deniz";
import { emitFinished } from "@/lib/finished-event";
import { t } from "@/lib/i18n";
import { setOwnTheme } from "@/lib/own-season";

let mockFocus: (() => void) | null = null;
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
  },
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const hidden = { includeHiddenElements: true };

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2027, 0, 5, 15, 0) });
  setOwnTheme(null, null);
  await setDenizHidden(false);
});
afterEach(() => jest.useRealTimers());

it("kedi ve sözü görünür; destekçi değilse şapkasızdır, destekçide temasının şapkasını takar", async () => {
  await render(<AskDeniz />);
  expect(screen.getByTestId("deniz-idle", hidden)).toBeTruthy();
  expect(screen.getByText(t("deniz.ask"))).toBeTruthy();
  expect(screen.queryByTestId(/deniz-hat/, hidden)).toBeNull();
  await act(async () => setOwnTheme("u", "winter"));
  expect(screen.getByTestId("deniz-hat-winter", hidden)).toBeTruthy();
});

it("bir şey bitirip ana sayfaya dönünce sevinir", async () => {
  await render(<AskDeniz />);
  emitFinished();
  await act(async () => mockFocus?.());
  expect(screen.getByTestId("deniz-happy", hidden)).toBeTruthy();
});

it("kapatılınca kedi gider, Asistan çubuğu kalır", async () => {
  await setDenizHidden(true);
  await render(<AskDeniz />);
  expect(screen.queryByTestId(/deniz-/, hidden)).toBeNull();
  expect(screen.getByText(t("home.ask"))).toBeTruthy();
  expect(screen.getByText(t("home.subtitle"))).toBeTruthy();
});
