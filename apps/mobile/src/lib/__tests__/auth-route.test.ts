import { firstRouteTarget, keepsFirstLink, needsGuestSignIn, signedInHome, signedInRedirect, signInRedirect } from "@/lib/auth-route";

it("oturum kapanınca KVKK / yasal sayfaya değil giriş ekranına", () => {
  expect(signInRedirect(false, false, true, "kvkk")).toEqual({ pending: true, go: true });
  expect(signInRedirect(false, false, true, "delete-account")).toEqual({ pending: true, go: true });
  expect(signInRedirect(false, false, true, "(app)")).toEqual({ pending: true, go: true });
});

it("router bizden sonra KVKK'ya atsa da giriş ekranına varana kadar yönlendirme sürer", () => {
  // 1. Oturum kapandı, hâlâ (app)'te: giriş ekranına git, bekliyor.
  let r = signInRedirect(false, false, true, "(app)");
  expect(r).toEqual({ pending: true, go: true });
  // 2. Router KVKK'ya düşürdü: yine giriş ekranına.
  r = signInRedirect(r.pending, true, true, "kvkk");
  expect(r).toEqual({ pending: true, go: true });
  // 3. Giriş ekranına varıldı: biter.
  r = signInRedirect(r.pending, true, true, "sign-in");
  expect(r).toEqual({ pending: false, go: false });
  // 4. Kullanıcı giriş ekranından KVKK metnini kendisi açtı: geri gönderilmez.
  expect(signInRedirect(r.pending, true, true, "kvkk")).toEqual({ pending: false, go: false });
});

it("zaten giriş akışındaysa ya da oturum açıksa dokunulmaz", () => {
  expect(signInRedirect(false, false, true, "sign-in")).toEqual({ pending: false, go: false });
  expect(signInRedirect(false, false, true, "auth-callback")).toEqual({ pending: false, go: false });
  expect(signInRedirect(false, true, true, "kvkk")).toEqual({ pending: false, go: false });
  expect(signInRedirect(true, false, false, "(app)")).toEqual({ pending: false, go: false });
  expect(signInRedirect(false, true, false, "(app)")).toEqual({ pending: false, go: false });
});

describe("signedInHome", () => {
  it("profil yoksa kullanıcı adı, yaş yoksa yaş kontrolü, yoksa uygulama", () => {
    expect(signedInHome(false, false)).toEqual({ segment: "onboarding", href: "/onboarding" });
    expect(signedInHome(true, true)).toEqual({ segment: "age-check", href: "/age-check" });
    expect(signedInHome(true, false)).toEqual({ segment: "(app)", href: "/" });
  });
});

describe("signedInRedirect", () => {
  it("Google ile yeni hesap: dönüş ekranı kapanıp KVKK'ya düşülünce kullanıcı adı ekranına gider", () => {
    let r = signedInRedirect(false, true, true, "auth-callback", "onboarding");
    expect(r).toEqual({ pending: true, go: true });
    // Router kendi yönlendirmesini sonra yaparsa (KVKK) yönlendirme sürer.
    r = signedInRedirect(r.pending, false, true, "kvkk", "onboarding");
    expect(r).toEqual({ pending: true, go: true });
    r = signedInRedirect(r.pending, false, true, "onboarding", "onboarding");
    expect(r).toEqual({ pending: false, go: false });
    // Vardıktan sonra yasal metinleri açmak serbest.
    expect(signedInRedirect(r.pending, false, true, "kvkk", "(app)")).toEqual({ pending: false, go: false });
  });

  it("uygulama oturum açıkken açıldıysa (çıkış görülmedi) bağlantıyla gelinen ekrana dokunmaz", () => {
    expect(signedInRedirect(false, false, true, "kvkk", "(app)")).toEqual({ pending: false, go: false });
  });

  it("oturum yoksa bir şey yapmaz; zaten hedefteyse yönlendirmez", () => {
    expect(signedInRedirect(true, true, false, "kvkk", "(app)")).toEqual({ pending: false, go: false });
    expect(signedInRedirect(false, true, true, "(app)", "(app)")).toEqual({ pending: false, go: false });
  });
});

describe("firstRouteTarget", () => {
  it("oturum açık, kullanıcı adı yok (Google ile yarıda kalan hesap): KVKK yerine kullanıcı adı ekranı", () => {
    expect(firstRouteTarget(false, false, false, "kvkk")).toBe("/onboarding");
    expect(firstRouteTarget(false, false, false, "onboarding")).toBeNull();
  });

  it("oturum yoksa giriş; yaş eksikse yaş kontrolü; her şey tamamsa uygulama", () => {
    expect(firstRouteTarget(true, false, false, "kvkk")).toBe("/sign-in");
    expect(firstRouteTarget(true, false, false, "sign-in")).toBeNull();
    expect(firstRouteTarget(false, true, true, "kvkk")).toBe("/age-check");
    expect(firstRouteTarget(false, true, false, "(app)")).toBeNull();
  });
});

describe("keepsFirstLink", () => {
  it("oturumsuz: yasal sayfalar, paylaşım ve giriş akışı bağlantıyla açık kalır", () => {
    for (const p of ["privacy", "/terms", "kvkk", "delete-account", "legal", "s/list/1", "join/abc", "auth-callback"])
      expect(keepsFirstLink(true, p)).toBe(true);
  });
  it("oturumsuz: korumalı bağlantı ve ana adres giriş ekranına gider", () => {
    for (const p of ["discover", "media/1", "", "/", null, undefined]) expect(keepsFirstLink(true, p)).toBe(false);
  });
  it("oturum açıkken bağlantıya dokunulmaz", () => {
    expect(keepsFirstLink(false, "media/1")).toBe(true);
    expect(keepsFirstLink(false, null)).toBe(false);
  });
});

describe("uygulama açıkken oturumsuz bağlantılar", () => {
  it.each(["library", "settings", "profile", "group/123", "media/123"])("%s giriş gerektirir", (path) => {
    expect(needsGuestSignIn("momenta://" + path)).toBe(true);
    expect(needsGuestSignIn("momenta:///" + path + "?from=widget")).toBe(true);
    expect(needsGuestSignIn("https://mymomenta.app/" + path)).toBe(true);
  });

  it.each([
    "momenta://kvkk", "momenta://privacy", "momenta://terms", "momenta://delete-account",
    "momenta://legal?doc=terms", "momenta://join/abc", "momenta://s/list/abc", "momenta://sign-in",
    "momenta://auth-callback?type=recovery#token=x", "https://www.mymomenta.app/s/group/code",
    "https://other.invalid/library", "momenta://%xx", "momenta://",
  ])("izin verilen ya da işlenmeyen adresi yönlendirmez: %s", (url) => {
    expect(needsGuestSignIn(url)).toBe(false);
  });
});
