import { authErrorTr } from "@/lib/auth-errors";
import { t } from "@/lib/i18n";

it("kapatılan hesap ve engelli e-posta için nereye yazılacağı söylenir", () => {
  expect(authErrorTr("User is banned")).toBe(t("authErrors.closed"));
  expect(authErrorTr("Database error saving new user")).toBe(t("authErrors.signupRefused"));
  expect(authErrorTr("Invalid login credentials")).toBe(t("authErrors.invalidCredentials"));
});

it("sızdırılmış şifre hem nedeninden hem metninden tanınır, kısa şifreyle karışmaz", () => {
  expect(authErrorTr({ message: "Weak password", reasons: ["pwned"] })).toBe(t("authErrors.passwordLeaked"));
  expect(authErrorTr("Password is known to be weak and easy to guess, please choose a different one.")).toBe(
    t("authErrors.passwordLeaked"),
  );
  expect(authErrorTr({ message: "Password should be at least 8 characters.", reasons: ["length"] })).toBe(
    t("authErrors.passwordShort"),
  );
});
