import { act, fireEvent, render, screen } from "@testing-library/react-native";

import NotSuggestedScreen from "@/app/(app)/not-suggested";
import { NotSuggestedBar } from "@/components/not-suggested-bar";
import { NotSuggestedButton } from "@/components/not-suggested-button";
import { t } from "@/lib/i18n";
import { clearNotSuggested, loadNotSuggested, notSuggest } from "@/lib/not-suggested";
import { showError } from "@/lib/report-error";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/fallback-cover", () => ({ FallbackCover: () => null }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));

const item = { id: "k1", title: "Kanal" };
const hidden = t("notSuggested.hidden", { title: "Kanal" });
const settle = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.reset();
  clearNotSuggested();
});

it("içerik sayfası: gizler, altta geri al çıkar, geri alınca düğme eski hâline döner", async () => {
  await render(
    <>
      <NotSuggestedButton {...item} />
      <NotSuggestedBar userId="me" />
    </>,
  );
  await settle();
  await fireEvent.press(screen.getByText(t("notSuggested.action")));
  await settle();
  expect(screen.getByText(hidden)).toBeTruthy();
  expect(screen.getByText(t("notSuggested.allow"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("notSuggested.undo")));
  await settle();
  expect(screen.queryByText(hidden)).toBeNull();
  expect(screen.getByText(t("notSuggested.action"))).toBeTruthy();
});

it("kaydedilemezse geri gelir ve hata gösterilir", async () => {
  await render(<NotSuggestedButton {...item} />);
  mockDb.respond("from:not_suggested", { error: { message: "ağ" } });
  await fireEvent.press(screen.getByText(t("notSuggested.action")));
  await settle();
  expect(showError).toHaveBeenCalled();
  expect(screen.getByText(t("notSuggested.action"))).toBeTruthy();
});

it("geri al çubuğu kısa süre sonra kalkar, seçim kalır", async () => {
  jest.useFakeTimers();
  try {
    await render(
      <>
        <NotSuggestedButton {...item} />
        <NotSuggestedBar userId="me" />
      </>,
    );
    await settle();
    await act(async () => notSuggest("me", item));
    expect(screen.getByText(hidden)).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(6000));
    expect(screen.queryByText(hidden)).toBeNull();
    expect(screen.getByText(t("notSuggested.allow"))).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

it("açılışta okunur; hesap değişince önceki hesabın seçimi kalmaz", async () => {
  await render(<NotSuggestedButton {...item} />);
  mockDb.respond("from:not_suggested", { data: [{ media_id: "k1" }] });
  await act(async () => loadNotSuggested("me"));
  expect(screen.getByText(t("notSuggested.allow"))).toBeTruthy();
  mockDb.respond("from:not_suggested", { data: [] });
  await act(async () => loadNotSuggested("baskasi"));
  expect(screen.getByText(t("notSuggested.action"))).toBeTruthy();
});

it("okuma sürerken yapılan seçimi eski yanıt ezmez", async () => {
  await render(<NotSuggestedButton {...item} />);
  await act(async () => loadNotSuggested("me"));
  mockDb.respond("from:not_suggested", { data: [] });
  await act(async () => {
    const loading = loadNotSuggested("me");
    await notSuggest("me", item);
    await loading;
  });
  expect(screen.getByText(t("notSuggested.allow"))).toBeTruthy();
});

it("Önerilmeyenler ekranı: listeler, geri alınca satır kalkar; boşsa nasıl eklendiğini söyler", async () => {
  mockDb.respond("from:not_suggested", {
    data: [{ media: { id: "k1", type: "youtube", title: "Kanal", poster_url: null } }, { media: null }],
  });
  await render(<NotSuggestedScreen />);
  await settle();
  expect(screen.getByText("Kanal")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(`Kanal: ${t("notSuggested.undo")}`));
  await settle();
  expect(screen.queryByText("Kanal")).toBeNull();
  expect(screen.getByText(t("notSuggested.empty"))).toBeTruthy();
});

it("Önerilmeyenler yüklenemezse boş sanılmaz", async () => {
  mockDb.respond("from:not_suggested", { error: { message: "ağ" } });
  await render(<NotSuggestedScreen />);
  await settle();
  expect(screen.getByText(t("notSuggested.loadFailed"))).toBeTruthy();
});
