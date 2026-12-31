import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import NewPasswordScreen from "@/app/(app)/new-password";
import { t } from "@/lib/i18n";

const mockUpdateUser = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: { auth: { updateUser: (...a: unknown[]) => mockUpdateUser(...a) } },
}));
jest.mock("@/lib/sessions", () => ({ signOutOtherDevices: jest.fn() }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() }, Stack: { Screen: () => null } }));

async function save(error: { message: string; reasons?: string[] }) {
  mockUpdateUser.mockResolvedValue({ data: {}, error });
  await render(<NewPasswordScreen />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("newPassword.newPassword")), "yeni-sifre-9");
  await fireEvent.changeText(screen.getByPlaceholderText(t("newPassword.again")), "yeni-sifre-9");
  await fireEvent.press(screen.getByText(t("common.save")));
}

it("sızdırılmış şifre kaydedilmez, nedeni yazar ve ekranda kalınır", async () => {
  await save({ message: "Password is known to be weak and easy to guess.", reasons: ["pwned"] });
  await waitFor(() => expect(screen.getByText(t("authErrors.passwordLeaked"))).toBeTruthy());
  expect(router.replace).not.toHaveBeenCalled();
});

it("başka bir hatada genel metin kalır", async () => {
  await save({ message: "boom" });
  await waitFor(() => expect(screen.getByText(t("newPassword.saveFailed"))).toBeTruthy());
});
