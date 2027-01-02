import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert, type AlertButton, Linking } from "react-native";

import SettingsScreen from "@/app/(app)/settings";
import SettingsSectionScreen from "@/app/(app)/settings/[section]";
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
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    useLocalSearchParams: () => ({ section: mockSection }),
    Redirect: ({ href }: { href: string }) => <Text>{`yönlendir:${href}`}</Text>,
    Stack: {
      Screen: ({ options }: { options: { headerTitle: string } }) => <Text>{`başlık:${options.headerTitle}`}</Text>,
    },
  };
});
jest.mock("expo-constants", () => ({ expoConfig: { version: "1.0.0" } }));
let mockSection = "account";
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

/** Bir kategori sayfasını açar. */
const openSection = (section: string) => {
  mockSection = section;
  return render(<SettingsSectionScreen />);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAdmin = false;
});

it("yönetim bölümü yalnızca yöneticiye görünür", async () => {
  await render(<SettingsScreen />);
  await waitFor(() => expect(screen.getByText(t("settings.signOut"))).toBeTruthy());
  expect(screen.queryByText(t("settings.groupAdmin"))).toBeNull();

  mockAdmin = true;
  await render(<SettingsScreen />);
  await waitFor(() => expect(screen.getByText(t("settings.groupAdmin"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("settings.groupAdmin")));
  expect(router.push).toHaveBeenCalledWith("/settings/admin");
  await openSection("admin");
  expect(screen.getByText(t("settings.moderation"))).toBeTruthy();
});

it("hesap silme: iki onaydan sonra siler ve çıkış yapar", async () => {
  jest.mocked(deleteAccount).mockResolvedValue(undefined);
  await openSection("account");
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
  await openSection("account");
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
  await openSection("account");
  await fireEvent.press(screen.getByText(t("settings.signOutAll")));
  await pressAlert(t("settings.signOutAll"));
  expect(mockSignOut).toHaveBeenLastCalledWith(true);
});

it("bütün cihazlardan çıkılamazsa söyler", async () => {
  await openSection("account");
  mockSignOut.mockRejectedValueOnce(new Error("Network request failed"));
  await fireEvent.press(screen.getByText(t("settings.signOutAll")));
  await pressAlert(t("settings.signOutAll"));
  await waitFor(() =>
    expect(showError).toHaveBeenCalledWith(expect.any(Error), "settings.signOutAll", t("settings.signOutAllFailed")),
  );
});

it("okundu bilgisi: onaydan sonra kapatılır", async () => {
  await openSection("privacy");
  await waitFor(() => expect(screen.getByText(t("settings.on"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("settings.receipts")));
  await pressAlert(t("settings.turnOff"));
  expect(setHideReadReceipts).toHaveBeenCalledWith(true);
  await waitFor(() => expect(screen.getByText(t("settings.off"))).toBeTruthy());
});

it("içerik adları: seçenekler açılır, seçim kaydedilir", async () => {
  await setTitleMode("auto");
  await openSection("appearance");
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
  await openSection("help");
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
  await openSection("appearance");
  expect(screen.queryByText(t("settings.hideTitleMemes"))).toBeNull();
  expect(screen.queryByText(t("supporterTheme.title"))).toBeNull();
  mockOpen = true;
});

it("Momo'nun yorumları ayrı kapatılır; kedi kapalıyken bu seçenek görünmez", async () => {
  await openSection("appearance");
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
  await openSection("appearance");
  await fireEvent.press(await screen.findByText(t("momo.settingOn")));
  await fireEvent.press(await screen.findByText(t("momo.settingOff")));
  expect(await screen.findByText(t("momo.settingOn"))).toBeTruthy();
});

it("ilk sayfa kısa kalır: kategoriler var, ayrıntılar ve tehlikeli işler içeride", async () => {
  await render(<SettingsScreen />);
  expect(await screen.findByText(t("settings.membership"))).toBeTruthy();
  expect(screen.getAllByRole("button").length).toBeLessThanOrEqual(11);
  for (const k of ["settings.theme", "blocked.title", "settings.deleteMine", "settings.resetAccount"] as const)
    expect(screen.queryByText(t(k))).toBeNull();
});

it("her ayar bir kategoride durur", async () => {
  const where = {
    account: ["editProfile", "changePassword", "switchAccount", "exportData", "signOutAll", "resetAccount"],
    privacy: ["privateAndComments", "receipts", "removedPosts"],
    appearance: ["theme", "language", "titleMode", "hideTitleMemes"],
    content: ["updateTaste"],
    help: ["sendFeedback", "howTo"],
  } as const;
  for (const [section, keys] of Object.entries(where)) {
    const view = await openSection(section);
    for (const k of keys) expect(screen.getByText(t(`settings.${k}`))).toBeTruthy();
    await view.unmount();
  }
  let view = await openSection("privacy");
  for (const [k, href] of [
    ["muted.title", "/muted"],
    ["blocked.title", "/blocked"],
  ] as const) {
    await fireEvent.press(screen.getByText(t(k)));
    expect(router.push).toHaveBeenLastCalledWith(href);
  }
  await view.unmount();
  view = await openSection("legal");
  expect(screen.getByText("belge:privacy")).toBeTruthy();
  expect(screen.getByText(t("dataSources.title"))).toBeTruthy();
});

it("bilinmeyen kategori ayarlara döner", async () => {
  await openSection("toString");
  expect(screen.getByText("yönlendir:/settings")).toBeTruthy();
});
