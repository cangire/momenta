import { MEDIA_TYPES } from "@momenta/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import OnboardingScreen from "@/app/onboarding";
import { t } from "@/lib/i18n";
import { acceptInvite, pendingInviter } from "@/lib/invite";
import { mediaTypeLabels } from "@/lib/labels";
import { showError } from "@/lib/report-error";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
// Gecikmesiz: kullanıcı adı denetimi yazar yazmaz.
jest.mock("@/lib/use-debounced", () => ({ useDebounced: <T,>(v: T) => v }));
jest.mock("@/lib/invite", () => ({
  pendingInviter: jest.fn(() => Promise.resolve(null)),
  acceptInvite: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/data-export", () => ({
  pickBackup: jest.fn(),
  restoreBackup: jest.fn(() => Promise.resolve()),
  backupSize: () => ({}),
}));
const mockAge = { system: true };
const mockRequestSystemAge = jest.fn(() => Promise.resolve(null as { band: string; source: string } | null));
const mockSaveAgeBand = jest.fn((_band: string, _source: string) => Promise.resolve("13+"));
jest.mock("@/lib/age", () => ({
  ...jest.requireActual("@/lib/age"),
  systemAgeAvailable: () => mockAge.system,
  requestSystemAge: () => mockRequestSystemAge(),
  saveAgeBand: (band: string, source: string) => mockSaveAgeBand(band, source),
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
const mockAuth = {
  session: { user: { id: "me" } },
  refreshProfile: jest.fn(() => Promise.resolve()),
  signOut: jest.fn(),
};
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));

beforeEach(() => {
  mockAge.system = true;
  mockDb.reset();
  jest.clearAllMocks();
});

const typeUsername = (v: string) =>
  fireEvent.changeText(screen.getByPlaceholderText(t("onboarding.usernamePlaceholder")), v);
const save = () => fireEvent.press(screen.getByText(t("common.continue")));
const show = (text: string) => waitFor(() => expect(screen.getByText(text)).toBeTruthy());

it("biçime uymayan kullanıcı adı kaydedilmez, sunucuya da sorulmaz", async () => {
  await render(<OnboardingScreen />);
  await typeUsername("a b");
  await show(t("onboarding.hintFormat"));
  await save();
  await show(t("onboarding.errFormat"));
  expect(mockDb.count("from:profiles")).toBe(0);
});

it.each([
  ["taken", "onboarding.hintTaken", "onboarding.errTaken"],
  ["reserved", "onboarding.hintReserved", "onboarding.errReserved"],
] as const)("sunucu '%s' derse uyarılır ve kaydedilmez", async (status, hint, err) => {
  mockDb.respond("rpc:username_status", { data: status });
  await render(<OnboardingScreen />);
  await typeUsername("can");
  await show(t(hint));
  await save();
  await show(t(err));
  expect(mockDb.count("from:profiles")).toBe(0);
});

it("uygun ad: @ atılır, küçük harfe çevrilir; boş görünen ad null; profil yenilenir", async () => {
  mockDb.respond("rpc:username_status", { data: "ok" });
  await render(<OnboardingScreen />);
  await typeUsername(" @Can_42 ");
  await show(t("onboarding.hintOk"));
  expect(mockDb.call("rpc:username_status").first("rpc")).toEqual({ p: "can_42" });
  await save();
  await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
  expect(mockDb.call("from:profiles").first("insert")).toEqual({
    id: "me",
    username: "can_42",
    display_name: null,
    hidden_types: [],
  });
  expect(acceptInvite).not.toHaveBeenCalled();
});

it("aynı anda alınan ad (23505) yakalanır", async () => {
  mockDb.respond("from:profiles", { error: { code: "23505", message: "dup" } });
  await render(<OnboardingScreen />);
  await typeUsername("can");
  await save();
  await show(t("onboarding.errTaken"));
  expect(mockAuth.refreshProfile).not.toHaveBeenCalled();
});

it("ilgi alanları: kapatılan türler kaydedilir, en az biri açık kalır", async () => {
  await render(<OnboardingScreen />);
  for (const type of MEDIA_TYPES) await fireEvent.press(screen.getByText(mediaTypeLabels()[type]));
  await typeUsername("can");
  await save();
  await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
  const hidden = (mockDb.call("from:profiles").first("insert") as { hidden_types: string[] }).hidden_types;
  expect(hidden).toHaveLength(MEDIA_TYPES.length - 1);
  expect(hidden).not.toContain(MEDIA_TYPES[MEDIA_TYPES.length - 1]);
});

it("davet bağlantısından gelen kişi önceden dolar; davet hata verse de hesap açılır", async () => {
  jest.mocked(pendingInviter).mockResolvedValue("ali");
  jest.mocked(acceptInvite).mockRejectedValue(new Error("ağ"));
  await render(<OnboardingScreen />);
  await waitFor(() => expect(screen.getByDisplayValue("ali")).toBeTruthy());
  await typeUsername("can");
  await save();
  await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
  expect(acceptInvite).toHaveBeenCalledWith("ali");
  expect(showError).toHaveBeenCalledWith(expect.any(Error), "onboarding.acceptInvite", t("onboarding.inviteFailed"));
});

const typeYear = (v: string) => fireEvent.changeText(screen.getByTestId("onboarding-birth-year"), v);

it("sistem yaş sinyali varsa doğum yılı sorulmaz; hesap açılınca Apple / Google'a sorulur", async () => {
  mockRequestSystemAge.mockResolvedValueOnce({ band: "13+", source: "apple" });
  await render(<OnboardingScreen />);
  expect(screen.queryByTestId("onboarding-birth-year")).toBeNull();
  await typeUsername("can");
  await save();
  await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
  expect(mockSaveAgeBand).toHaveBeenCalledWith("13+", "apple");
});

it("sistem sinyali paylaşılmazsa yaş kaydedilmez (yaş ekranı açılır)", async () => {
  await render(<OnboardingScreen />);
  await typeUsername("can");
  await save();
  await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
  expect(mockSaveAgeBand).not.toHaveBeenCalled();
});

describe("sistem yaş sinyali yokken", () => {
  beforeEach(() => {
    mockAge.system = false;
  });

  it("doğum yılı boş ya da geçersizse hesap açılmaz", async () => {
    await render(<OnboardingScreen />);
    await typeUsername("can");
    await typeYear("18");
    await save();
    await show(t("ageCheck.badYear"));
    expect(mockDb.count("from:profiles")).toBe(0);
    expect(mockSaveAgeBand).not.toHaveBeenCalled();
  });

  it("doğum yılı yaş bandı olarak kaydedilir; sisteme sorulmaz", async () => {
    await render(<OnboardingScreen />);
    await typeUsername("can");
    await typeYear("2001");
    await save();
    await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
    expect(mockSaveAgeBand).toHaveBeenCalledWith("13+", "self");
    expect(mockRequestSystemAge).not.toHaveBeenCalled();
  });

  it("13 yaş altı yıl kaydedilir (kapı hesabı kilitler)", async () => {
    await render(<OnboardingScreen />);
    await typeUsername("can");
    await typeYear(String(new Date().getFullYear() - 8));
    await save();
    await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
    expect(mockSaveAgeBand).toHaveBeenCalledWith("under13", "self");
  });

  it("yaş kaydı hata verse de hesap açılır", async () => {
    mockSaveAgeBand.mockRejectedValueOnce(new Error("ağ"));
    await render(<OnboardingScreen />);
    await typeUsername("can");
    await typeYear("1995");
    await save();
    await waitFor(() => expect(mockAuth.refreshProfile).toHaveBeenCalled());
  });
});
