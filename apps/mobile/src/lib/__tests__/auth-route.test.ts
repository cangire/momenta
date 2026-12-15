import { signInRedirect } from "@/lib/auth-route";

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
