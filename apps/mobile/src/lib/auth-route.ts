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
 * Oturum açıkken doğru ekrana yönlendirme (signInRedirect'in tersi). Gidilecek ekran değişince (`homeChanged`: giriş
 * yapıldı, kullanıcı adı seçildi, profil bir an okunamayıp geri geldi…) eski ekran kapanır ve Expo Router erişilebilir
 * ilk ekrana (KVKK metni) düşer. Uygulama oturum açıkken açıldığında bağlantıyla gelinen ekrana dokunmaz. Hedefe
 * varınca biter.
 */
export function signedInRedirect(
  pending: boolean,
  homeChanged: boolean,
  signedIn: boolean,
  segment: string | undefined,
  target: string,
): { pending: boolean; go: boolean } {
  if (!signedIn) return { pending: false, go: false };
  const next = pending || homeChanged;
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

/** momenta://group/… biçiminde ilk bölüm host olarak okunabilir. Sorgu ve fragment rota değildir. */
export function guestLinkPath(url: string): string | null {
  const match = /^(?:momenta:\/\/|https:\/\/(?:(?:www\.)?mymomenta\.app|cangires-team-momenta\.expo\.app)\/)([^?#]*)/i.exec(url);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).replace(/^\/+/, "");
  } catch {
    return null;
  }
}

export function needsGuestSignIn(url: string): boolean {
  const path = guestLinkPath(url);
  return !!path && !keepsFirstLink(true, path);
}
