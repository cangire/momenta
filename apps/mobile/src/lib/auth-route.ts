/** Oturum yokken açık kalabilen ekranlar (giriş akışı). */
const SIGNED_OUT_SCREENS = ["sign-in", "auth-callback"];

/**
 * Çıkıştan sonra giriş ekranına yönlendirme. Korumalı ekranlar kapanınca Expo Router erişilebilir ilk ekrana (ör. KVKK
 * metni) düşüyor. Oturum kapandığı anda yönlendirme "bekliyor" olur ve kullanıcı giriş akışına varana kadar sürer
 * (router kendi yönlendirmesini bizimkinden sonra yapsa da). Giriş ekranına varınca biter; oradan yasal metinleri açmak
 * serbest.
 */
export function signInRedirect(
  pending: boolean,
  wasSignedOut: boolean,
  signedOut: boolean,
  segment: string | undefined,
): { pending: boolean; go: boolean } {
  if (!signedOut) return { pending: false, go: false };
  const next = pending || !wasSignedOut;
  if (!next) return { pending: false, go: false };
  if (SIGNED_OUT_SCREENS.includes(segment ?? "")) return { pending: false, go: false };
  return { pending: true, go: true };
}
