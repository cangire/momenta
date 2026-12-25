import { authErrorTr } from "@/lib/auth-errors";
import { t } from "@/lib/i18n";

it("kapatılan hesap ve engelli e-posta için nereye yazılacağı söylenir", () => {
  expect(authErrorTr("User is banned")).toBe(t("authErrors.closed"));
  expect(authErrorTr("Database error saving new user")).toBe(t("authErrors.signupRefused"));
  expect(authErrorTr("Invalid login credentials")).toBe(t("authErrors.invalidCredentials"));
});
