import { act, render, screen } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";

import { AskMomo } from "@/components/ask-momo";
import { setMomoHidden } from "@/lib/momo";
import { emitFinished } from "@/lib/finished-event";
import { t } from "@/lib/i18n";
import { EVERY_MS, FIRST_MS, LENGTH, MOMO_GESTURES, resetGestures } from "@/lib/momo-gesture";
import { emitMomoMoment } from "@/lib/momo-moment";
import { loadOwnTheme, setOwnTheme, THEME_WAIT_MS } from "@/lib/own-season";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getThemeChoice, type ThemeChoice } from "@/lib/supporter-theme";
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

jest.mock("@/lib/supporter-theme", () => ({
  ...jest.requireActual("@/lib/supporter-theme"),
  getThemeChoice: jest.fn(async () => null),
}));

jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => false }));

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

describe("destekçinin şapkası sonradan belirmez", () => {
  const cat = () => screen.queryByTestId("momo-idle", hidden);
  const hat = (s: string) => screen.queryByTestId(`momo-hat-${s}`, hidden);
  /** Sunucunun cevabı elle verilir. */
  const slowServer = () => {
    let answer: (choice: ThemeChoice) => void = () => {};
    jest.mocked(getThemeChoice).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    return (choice: ThemeChoice) => act(async () => answer(choice));
  };

  it("ilk açılışta tema gelene kadar bekler, sonra şapkasıyla belirir", async () => {
    await AsyncStorage.removeItem("momenta.ownTheme");
    const answer = slowServer();
    await render(<AskMomo />);
    await act(async () => void loadOwnTheme("u", true));
    expect(cat()).toBeNull();
    await answer("winter");
    expect([cat(), hat("winter")].every(Boolean)).toBe(true);
  });

  it("sonraki açılışlarda cihazdaki tercihle hemen belirir, sunucudaki değiştiyse ona geçer", async () => {
    setOwnTheme("u", "winter");
    setOwnTheme(null, null);
    const answer = slowServer();
    await render(<AskMomo />);
    await act(async () => void loadOwnTheme("u", true));
    expect(hat("winter")).toBeTruthy();
    await answer("autumn");
    expect(hat("autumn")).toBeTruthy();
  });

  it("cihazdaki tercih başka hesabınsa kullanılmaz; cevap gelmezse Momo şapkasız da olsa belirir", async () => {
    setOwnTheme("baska", "winter");
    setOwnTheme(null, null);
    slowServer();
    await render(<AskMomo />);
    await act(async () => void loadOwnTheme("u", true));
    expect(cat()).toBeNull();
    await act(async () => jest.advanceTimersByTime(THEME_WAIT_MS));
    expect(cat()).toBeTruthy();
    expect(screen.queryByTestId(/momo-hat/, hidden)).toBeNull();
  });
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

it("kutu gelirken söz çekilir, Momo'ya yer açılır; jest bitince geri gelir", async () => {
  resetGestures();
  // Karıştırma listeyi olduğu gibi bırakır; canlandırma hedefine hemen varır, süresi dolunca biter.
  jest.spyOn(Math, "random").mockReturnValue(0.999);
  jest.spyOn(Animated, "timing").mockImplementation((value, { toValue, duration }) => {
    let timer: ReturnType<typeof setTimeout>;
    return {
      start: (done?: (result: { finished: boolean }) => void) => {
        (value as Animated.Value).setValue(toValue as number);
        timer = setTimeout(() => done?.({ finished: true }), duration);
      },
      stop: () => clearTimeout(timer),
      reset: () => {},
      _isUsingNativeDriver: () => false,
    } as unknown as Animated.CompositeAnimation;
  });
  await render(<AskMomo />);
  await act(async () => mockFocus?.());
  const voice = () => StyleSheet.flatten(screen.getByTestId("momo-line").props.style).opacity;
  const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
  await pass(FIRST_MS);
  for (const g of MOMO_GESTURES.slice(0, MOMO_GESTURES.indexOf("box"))) {
    expect(screen.getByTestId(`momo-${g}`, hidden)).toBeTruthy();
    expect(voice()).toBe(1);
    await pass(LENGTH[g]);
    await pass(EVERY_MS);
  }
  expect(screen.getByTestId("momo-box", hidden)).toBeTruthy();
  expect(voice()).toBe(0);
  await pass(LENGTH.box);
  expect(screen.queryByTestId("momo-box", hidden)).toBeNull();
  expect(voice()).toBe(1);
  jest.restoreAllMocks();
});
