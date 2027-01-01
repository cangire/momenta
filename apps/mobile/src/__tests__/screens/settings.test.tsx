import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, type AlertButton, Linking } from "react-native";

import SettingsScreen from "@/app/(app)/settings";
import { WEB_SITE_URL } from "@/constants/site";
import { showError } from "@/lib/report-error";
import { t } from "@/lib/i18n";
import { deleteAccount, ReauthRequiredError } from "@/lib/profile";
import { setHideReadReceipts } from "@/lib/social";
import { getTitleMode, setTitleMode } from "@/lib/title-mode";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return { router: { push: jest.fn() }, useFocusEffect: (cb: () => void) => useEffect(cb, [cb]) };
});
jest.mock("expo-constants", () => ({ expoConfig: { version: "1.0.0" } }));
let mockAdmin = false;
let mockOpen = true;
jest.mock("@/lib/payments", () => ({ usePaymentsOpen: () => mockOpen }));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: jest.fn((fn: string) =>
      Promise.resolve({ data: fn === "admin_access" ? (mockAdmin ? "ok" : "none") : null, error: null }),
    ),
  },
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/lib/profile", () => {
  class ReauthRequiredError extends Error {}
  return { deleteAccount: jest.fn(), ReauthRequiredError };
});
jest.mock("@/lib/social", () => ({
  getHideReadReceipts: () => Promise.resolve(false),
  setHideReadReceipts: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/title-memes-pref", () => ({
  getHideTitleMemes: () => Promise.resolve(false),
  setHideTitleMemes: jest.fn(),
}));
jest.mock("@/lib/invite", () => ({ shareInvite: jest.fn() }));
jest.mock("@/lib/data-export", () => ({ exportMyData: jest.fn(), pickBackup: jest.fn(), restoreBackup: jest.fn() }));
jest.mock("@/lib/legal", () => ({ legalDoc: (k: string) => ({ title: `belge:${k}` }) }));
jest.mock("@/components/account-switcher", () => ({ AccountSwitcher: () => null }));
const mockSignOut = jest.fn((_everywhere?: boolean) => Promise.resolve());
const mockAuth = {
  session: { user: { id: "me" } },
  profile: { username: "can", display_name: "Can", is_supporter: false },
  signOut: mockSignOut,
};
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));

/** Son açılan uyarıdaki düğmeye basar. */
const alert = jest.spyOn(Alert, "alert");
const pressAlert = async (text: string) => {
  const buttons = (alert.mock.calls.at(-1)?.[2] ?? []) as AlertButton[];
  const b = buttons.find((x) => x.text === text);
  if (!b) throw new Error(`Uyarıda "${text}" yok: ${buttons.map((x) => x.text).join(", ")}`);
  await b.onPress?.();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAdmin = false;
});

it("yönetim bölümü yalnızca yöneticiye görünür", async () => {
  await render(<SettingsScreen />);
  await waitFor(() => expect(screen.getByText(t("settings.signOut"))).toBeTruthy());
  expect(screen.queryByText(t("settings.moderation"))).toBeNull();

  mockAdmin = true;
  await render(<SettingsScreen />);
  await waitFor(() => expect(screen.getByText(t("settings.moderation"))).toBeTruthy());
});

it("hesap silme: iki onaydan sonra siler ve çıkış yapar", async () => {
  jest.mocked(deleteAccount).mockResolvedValue(undefined);
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(t("settings.deleteMine")));
  expect(deleteAccount).not.toHaveBeenCalled();
  await pressAlert(t("common.continue"));
  expect(deleteAccount).not.toHaveBeenCalled();
  await pressAlert(t("settings.deleteMine"));
  expect(deleteAccount).toHaveBeenCalled();
  expect(mockSignOut).toHaveBeenCalled();
});

it("hesap silme: yeniden giriş gerekiyorsa silmez, çıkış önerir", async () => {
  jest.mocked(deleteAccount).mockRejectedValue(new ReauthRequiredError());
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(t("settings.deleteMine")));
  await pressAlert(t("common.continue"));
  await pressAlert(t("settings.deleteMine"));
  expect(alert.mock.calls.at(-1)?.[0]).toBe(t("settings.reauthTitle"));
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("çıkış onay ister", async () => {
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(t("settings.signOut")));
  expect(mockSignOut).not.toHaveBeenCalled();
  await pressAlert(t("common.cancel"));
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("çıkış yalnızca bu cihazda, bütün cihazlardan çıkış ayrı satırda", async () => {
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(t("settings.signOut")));
  await pressAlert(t("settings.signOut"));
  expect(mockSignOut).toHaveBeenLastCalledWith();
  await fireEvent.press(screen.getByText(t("settings.signOutAll")));
  await pressAlert(t("settings.signOutAll"));
  expect(mockSignOut).toHaveBeenLastCalledWith(true);
});

it("bütün cihazlardan çıkılamazsa söyler", async () => {
  await render(<SettingsScreen />);
  mockSignOut.mockRejectedValueOnce(new Error("Network request failed"));
  await fireEvent.press(screen.getByText(t("settings.signOutAll")));
  await pressAlert(t("settings.signOutAll"));
  await waitFor(() =>
    expect(showError).toHaveBeenCalledWith(expect.any(Error), "settings.signOutAll", t("settings.signOutAllFailed")),
  );
});

it("okundu bilgisi: onaydan sonra kapatılır", async () => {
  await render(<SettingsScreen />);
  await waitFor(() => expect(screen.getByText(t("settings.on"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("settings.receipts")));
  await pressAlert(t("settings.turnOff"));
  expect(setHideReadReceipts).toHaveBeenCalledWith(true);
  await waitFor(() => expect(screen.getByText(t("settings.off"))).toBeTruthy());
});

it("içerik adları: seçenekler açılır, seçim kaydedilir", async () => {
  await setTitleMode("auto");
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(t("settings.titleMode")));
  expect(screen.getByText(t("settings.titleModeLocalHint"))).toBeTruthy();
  expect(screen.getByRole("radio", { name: new RegExp(t("settings.titleModeAuto")) }).props.accessibilityState).toEqual(
    {
      checked: true,
    },
  );
  await fireEvent.press(screen.getByText(t("settings.titleModeLocal")));
  expect(getTitleMode()).toBe("local");
  await setTitleMode("auto");
});

it("telefonda “Bilgisayardan kullan” web sitesini açar", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(t("settings.webVersion")));
  expect(open).toHaveBeenCalledWith(WEB_SITE_URL);
  open.mockRestore();
});

it("satış kapalıyken üyelik ve yalnızca üyelere açık ayar satırı görünmez", async () => {
  await render(<SettingsScreen />);
  expect(await screen.findByText(t("settings.membership"))).toBeTruthy();
  mockOpen = false;
  await render(<SettingsScreen />);
  await waitFor(() => expect(screen.getByText(t("settings.signOut"))).toBeTruthy());
  expect(screen.queryByText(t("settings.membership"))).toBeNull();
  expect(screen.queryByText(t("settings.hideTitleMemes"))).toBeNull();
  expect(screen.queryByText(t("supporterTheme.title"))).toBeNull();
  mockOpen = true;
});

it("Momo'nun yorumları ayrı kapatılır; kedi kapalıyken bu seçenek görünmez", async () => {
  await render(<SettingsScreen />);
  await fireEvent.press(await screen.findByText(t("momo.quietOn")));
  expect(await screen.findByText(t("momo.quietOff"))).toBeTruthy();
  expect(screen.getByText(t("momo.settingOn"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("momo.quietOff")));
  await fireEvent.press(screen.getByText(t("momo.settingOn")));
  expect(screen.queryByText(t("momo.quiet"))).toBeNull();
  await fireEvent.press(screen.getByText(t("momo.settingOff")));
  expect(await screen.findByText(t("momo.quietOn"))).toBeTruthy();
});

it("kedi Momo ayarlardan kapatılır ve yeniden açılır", async () => {
  await render(<SettingsScreen />);
  await fireEvent.press(await screen.findByText(t("momo.settingOn")));
  await fireEvent.press(await screen.findByText(t("momo.settingOff")));
  expect(await screen.findByText(t("momo.settingOn"))).toBeTruthy();
});
