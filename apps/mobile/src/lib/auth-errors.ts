/** Supabase Auth hata mesajlarını Türkçeye çevirir. */
import { t } from "@/lib/i18n";
export function authErrorTr(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return t("authErrors.invalidCredentials");
  if (m.includes("email not confirmed")) return t("authErrors.emailNotConfirmed");
  if (m.includes("user already registered")) return t("authErrors.alreadyRegistered");
  if (m.includes("password should be at least")) return t("authErrors.passwordShort");
  if (m.includes("unable to validate email") || m.includes("invalid format")) return t("authErrors.invalidEmail");
  // İki adımlı girişi olan hesap: şifre ancak kod girilmiş oturumda değişir.
  if (m.includes("aal2")) return t("authErrors.needCode");
  if (m.includes("rate limit")) return t("authErrors.rateLimit");
  if (m.includes("network")) return t("authErrors.network");
  if (m.includes("banned")) return t("authErrors.closed");
  // Kapatılan bir hesabın e-postası: sunucu kaydı reddeder, nedenini söylemez.
  if (m.includes("database error saving new user") || m.includes("email_blocked")) return t("authErrors.signupRefused");
  return message;
}
