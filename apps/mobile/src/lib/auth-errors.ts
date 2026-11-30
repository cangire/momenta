/** Supabase Auth hata mesajlarını Türkçeye çevirir. */
import { t } from "@/lib/i18n";
export function authErrorTr(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return t("authErrors.invalidCredentials");
  if (m.includes("email not confirmed")) return t("authErrors.emailNotConfirmed");
  if (m.includes("user already registered")) return t("authErrors.alreadyRegistered");
  if (m.includes("password should be at least")) return t("authErrors.passwordShort");
  if (m.includes("unable to validate email") || m.includes("invalid format")) return t("authErrors.invalidEmail");
  if (m.includes("rate limit")) return t("authErrors.rateLimit");
  if (m.includes("network")) return t("authErrors.network");
  return message;
}
