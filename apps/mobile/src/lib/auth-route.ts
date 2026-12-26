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

/** Oturum açıkken gidilecek ilk ekran: profil yoksa kullanıcı adı seçimi, yaş bilgisi yoksa yaş kontrolü, yoksa uygulama. */
export function signedInHome(hasProfile: boolean, needsAge: boolean): { segment: string; href: string } {
  if (!hasProfile) return { segment: "onboarding", href: "/onboarding" };
  if (needsAge) return { segment: "age-check", href: "/age-check" };
  return { segment: "(app)", href: "/" };
}

/**
 * Girişten sonra doğru ekrana yönlendirme (signInRedirect'in tersi). Google / Apple ve e-posta onayı /auth-callback'e
 * döner; oturum açılınca o ekran kapanır ve Expo Router erişilebilir ilk ekrana (KVKK metni) düşer. Yalnızca bu oturumda
 * önce çıkış durumu görüldüyse (gerçek bir giriş) devreye girer; uygulama oturum açıkken açıldığında bağlantıyla gelinen
 * ekrana dokunmaz. Hedef ekrana varınca biter.
 */
export function signedInRedirect(
  pending: boolean,
  sawSignedOut: boolean,
  signedIn: boolean,
  segment: string | undefined,
  target: string,
): { pending: boolean; go: boolean } {
  if (!signedIn) return { pending: false, go: false };
  const next = pending || sawSignedOut;
  if (!next || segment === target) return { pending: false, go: false };
  return { pending: true, go: true };
}

/** Oturumsuz, bağlantıyla açılabilen sayfalar: mağazalara verilen yasal adresler, paylaşım sayfası, grup daveti, giriş akışı. */
const PUBLIC_SCREENS = [...SIGNED_OUT_SCREENS, "legal", "privacy", "terms", "kvkk", "delete-account", "s", "join"];

/**
 * İlk açılışta bağlantıyla gelinen ekrana dokunulmasın mı? Oturum açıkken her bağlantı kalır; oturum yokken yalnızca
 * herkese açık sayfalar (korumalı bir bağlantı KVKK metnine düşerdi, giriş ekranına gitmeli).
 */
export function keepsFirstLink(signedOut: boolean, path: string | null | undefined): boolean {
  const first = (path ?? "").split("/").find(Boolean);
  if (!first) return false;
  return !signedOut || PUBLIC_SCREENS.includes(first);
}

/**
 * İlk açılışta gidilecek ekran (bağlantıyla açılmadıysa): oturum yoksa giriş, varsa signedInHome. Zaten oradaysa null.
 * Oturum açık ama kullanıcı adı yokken (Google ile açılıp yarıda kalan hesap) uygulama KVKK metninde açılıyordu.
 */
export function firstRouteTarget(
  signedOut: boolean,
  hasProfile: boolean,
  needsAge: boolean,
  segment: string | undefined,
): string | null {
  const home = signedOut ? { segment: "sign-in", href: "/sign-in" } : signedInHome(hasProfile, needsAge);
  return segment === home.segment ? null : home.href;
}
