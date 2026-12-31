import { act, render, screen } from "@testing-library/react-native";

import { AskMomo } from "@/components/ask-momo";
import { setMomoHidden } from "@/lib/momo";
import { emitFinished } from "@/lib/finished-event";
import { t } from "@/lib/i18n";
import { emitMomoMoment } from "@/lib/momo-moment";
import { setOwnTheme } from "@/lib/own-season";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

let mockFocus: (() => void) | null = null;
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
  },
}));
const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const hidden = { includeHiddenElements: true };

beforeEach(async () => {
  mockDb.reset();
  jest.useFakeTimers({ now: new Date(2027, 0, 5, 15, 0) });
  setOwnTheme(null, null);
  await setMomoHidden(false);
});
afterEach(() => jest.useRealTimers());

it("kedi ve sözü görünür; destekçi değilse şapkasızdır, destekçide temasının şapkasını takar", async () => {
  await render(<AskMomo />);
  expect(screen.getByTestId("momo-idle", hidden)).toBeTruthy();
  expect(screen.getByText(t("momo.ask"))).toBeTruthy();
  expect(screen.queryByTestId(/momo-hat/, hidden)).toBeNull();
  await act(async () => setOwnTheme("u", "winter"));
  expect(screen.getByTestId("momo-hat-winter", hidden)).toBeTruthy();
});

it("bir şey bitirip ana sayfaya dönünce sevinir", async () => {
  await render(<AskMomo />);
  emitFinished();
  await act(async () => mockFocus?.());
  expect(screen.getByTestId("momo-happy", hidden)).toBeTruthy();
});

it("bitirdiğin şeye göre takar: müzikte kulaklık", async () => {
  mockDb.respond("from:media_items", { data: { type: "music" } });
  await render(<AskMomo />);
  emitFinished();
  emitMomoMoment({ mediaId: "m1", kind: "completed" });
  await act(async () => mockFocus?.());
  expect(await screen.findByTestId("momo-gear-headphones", hidden)).toBeTruthy();
});

it("kapatılınca kedi gider, Asistan çubuğu kalır", async () => {
  await setMomoHidden(true);
  await render(<AskMomo />);
  expect(screen.queryByTestId(/momo-/, hidden)).toBeNull();
  expect(screen.getByText(t("home.ask"))).toBeTruthy();
  expect(screen.getByText(t("home.subtitle"))).toBeTruthy();
});
