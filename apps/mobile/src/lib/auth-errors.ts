/** Supabase Auth hata mesajlarını Türkçeye çevirir. */
export function authErrorTr(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-posta veya şifre hatalı.";
  if (m.includes("email not confirmed")) return "E-posta adresini henüz onaylamadın. Gelen kutunu kontrol et.";
  if (m.includes("user already registered")) return "Bu e-posta ile zaten bir hesap var.";
  if (m.includes("password should be at least")) return "Şifre en az 6 karakter olmalı.";
  if (m.includes("unable to validate email") || m.includes("invalid format"))
    return "Geçerli bir e-posta adresi gir.";
  if (m.includes("rate limit")) return "Çok fazla deneme yaptın, biraz sonra tekrar dene.";
  if (m.includes("network")) return "Bağlantı hatası. İnternetini kontrol et.";
  return message;
}
