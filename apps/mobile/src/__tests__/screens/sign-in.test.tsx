import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert } from "react-native";

import SignInScreen from "@/app/sign-in";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
const mockAuth = {
  signInWithPassword: jest.fn(),
  signUp: jest.fn(),
  verifyOtp: jest.fn(),
  resend: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  updateUser: jest.fn(),
  setSession: jest.fn(),
};
const mockInvoke = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: {
    get auth() {
      return mockAuth;
    },
    functions: { invoke: (...a: unknown[]) => mockInvoke(...a) },
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-linking", () => ({ createURL: (p: string) => `momenta://${p}` }));
jest.mock("@/components/account-switcher", () => ({ AccountSwitcher: () => null }));
jest.mock("@/components/captcha", () => ({ Captcha: () => null, captchaEnabled: false }));
jest.mock("@/components/legal-links", () => ({ LegalLink: () => null }));
const mockSignInWithProvider = jest.fn();
jest.mock("@/lib/oauth", () => ({
  signInWithProvider: (...a: unknown[]) => mockSignInWithProvider(...a),
}));
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ addingAccount: false, setAddingAccount: jest.fn() }),
}));

const ok = { data: { user: null, session: null }, error: null };

beforeEach(async () => {
  jest.clearAllMocks();
  for (const fn of Object.values(mockAuth)) fn.mockResolvedValue(ok);
  // Kullanım Şartları daha önce onaylanmış (onay kutusunun kendisi aşağıda ayrıca sınanıyor).
  await AsyncStorage.setItem("momenta.termsAccepted.v2", "1");
});

const type = (placeholder: string, text: string) =>
  fireEvent.changeText(screen.getByPlaceholderText(placeholder), text);
const press = (title: string) => fireEvent.press(screen.getByText(title));
const show = (text: string) => waitFor(() => expect(screen.getByText(text)).toBeTruthy());

describe("giriş", () => {
  it("boş form gönderilmez", async () => {
    await render(<SignInScreen />);
    await press(t("signIn.signIn"));
    await show(t("signIn.credentialsRequiredSignIn"));
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("e-postayla giriş: adres kırpılır", async () => {
    await render(<SignInScreen />);
    await type(t("signIn.emailOrUsername"), "  can@ornek.com ");
    await type(t("signIn.password"), "gizli123");
    await press(t("signIn.signIn"));
    await waitFor(() =>
      expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
        email: "can@ornek.com",
        password: "gizli123",
        options: {},
      }),
    );
  });

  it("onaylanmamış hesapla giriş kod ekranına geçer", async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Email not confirmed" } });
    await render(<SignInScreen />);
    await type(t("signIn.emailOrUsername"), "can@ornek.com");
    await type(t("signIn.password"), "gizli123");
    await press(t("signIn.signIn"));
    await show(t("signIn.notVerifiedYet"));
    expect(screen.getByPlaceholderText(t("signIn.codePlaceholder"))).toBeTruthy();
  });

  it("@ yoksa kullanıcı adıyla giriş: sunucu fonksiyonu, sonra oturum", async () => {
    mockInvoke.mockResolvedValue({ data: { access_token: "a", refresh_token: "r" }, error: null });
    await render(<SignInScreen />);
    await type(t("signIn.emailOrUsername"), " can ");
    await type(t("signIn.password"), "gizli123");
    await press(t("signIn.signIn"));
    await waitFor(() => expect(mockAuth.setSession).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" }));
    expect(mockInvoke).toHaveBeenCalledWith("username-login", {
      body: { username: "can", password: "gizli123", captchaToken: null },
    });
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("kullanıcı adıyla giriş reddedilirse sunucunun mesajı gösterilir", async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ error: "Çok fazla deneme" })) },
    });
    await render(<SignInScreen />);
    await type(t("signIn.emailOrUsername"), "can");
    await type(t("signIn.password"), "x");
    await press(t("signIn.signIn"));
    await show("Çok fazla deneme");
    expect(mockAuth.setSession).not.toHaveBeenCalled();
  });
});

describe("kayıt", () => {
  async function signUpWith(password: string) {
    await render(<SignInScreen />);
    await press(t("signIn.noAccount"));
    await type(t("signIn.email"), "yeni@ornek.com");
    await type(t("signIn.password"), password);
    await press(t("signIn.signUp"));
  }

  it.each([
    ["kısa1", "signIn.ruleLengthProblem"],
    ["12345678901", "signIn.ruleLetterProblem"],
    ["yalnizcaharf", "signIn.ruleDigitProblem"],
    ["Sifre123", "signIn.passwordCommon"],
  ])("zayıf şifre (%s) sunucuya gitmez", async (password, problem) => {
    await signUpWith(password);
    await show(t(problem as Parameters<typeof t>[0]));
    expect(mockAuth.signUp).not.toHaveBeenCalled();
  });

  it("e-posta onayı açıkken kod ekranına geçer; onay bağlantısı uygulamaya döner", async () => {
    await signUpWith("guclu-sifre-42");
    await show(t("signIn.verificationSent", { email: "yeni@ornek.com" }));
    expect(mockAuth.signUp).toHaveBeenCalledWith({
      email: "yeni@ornek.com",
      password: "guclu-sifre-42",
      options: { emailRedirectTo: "momenta://auth-callback" },
    });
  });

  it("kayıtlı e-posta (boş kimlik) yakalanır, girişe döner", async () => {
    mockAuth.signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    await signUpWith("guclu-sifre-42");
    await show(t("signIn.alreadyHasAccount"));
    expect(screen.getByText(t("signIn.welcomeBack"))).toBeTruthy();
  });

  it("doğrulama kodu biçimi denetlenir, sonra signup türüyle doğrulanır", async () => {
    await signUpWith("guclu-sifre-42");
    await show(t("signIn.verify"));
    await type(t("signIn.codePlaceholder"), "12");
    await press(t("signIn.verify"));
    await show(t("signIn.codeIncomplete"));
    expect(mockAuth.verifyOtp).not.toHaveBeenCalled();
    await type(t("signIn.codePlaceholder"), " 12345678 ");
    await press(t("signIn.verify"));
    await waitFor(() =>
      expect(mockAuth.verifyOtp).toHaveBeenCalledWith({ email: "yeni@ornek.com", token: "12345678", type: "signup" }),
    );
  });
});

describe("şifremi unuttum", () => {
  async function openForgot() {
    await render(<SignInScreen />);
    await press(t("signIn.forgotPassword"));
  }

  it("geçersiz e-postada kod istenmez", async () => {
    await openForgot();
    await type(t("signIn.email"), "can");
    await press(t("signIn.sendCode"));
    await show(t("signIn.forgotEnterEmail"));
    expect(mockAuth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  async function toReset() {
    await openForgot();
    await type(t("signIn.email"), "can@ornek.com");
    await press(t("signIn.sendCode"));
    await show(t("signIn.resetSent"));
    expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith("can@ornek.com", {
      redirectTo: "momenta://auth-callback",
    });
  }

  it("kod doğrulanınca yeni şifre kaydedilir", async () => {
    await toReset();
    await type(t("signIn.code"), "12345678");
    await type(t("signIn.newPassword"), "yeni-sifre-9");
    await press(t("signIn.savePassword"));
    await waitFor(() => expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: "yeni-sifre-9" }));
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({ email: "can@ornek.com", token: "12345678", type: "recovery" });
  });

  it("kod yanlışsa şifre değişmez; yeni şifre de kurallara uymalı", async () => {
    await toReset();
    await type(t("signIn.code"), "12345678");
    await type(t("signIn.newPassword"), "kisa");
    await press(t("signIn.savePassword"));
    await show(t("signIn.ruleLengthProblem"));
    mockAuth.verifyOtp.mockResolvedValue({ data: {}, error: { message: "Token has expired" } });
    await type(t("signIn.newPassword"), "yeni-sifre-9");
    await press(t("signIn.savePassword"));
    await show(t("signIn.codeInvalid"));
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });
});

describe("sızdırılmış şifre", () => {
  const leaked = {
    message: "Password is known to be weak and easy to guess, please choose a different one.",
    reasons: ["pwned"],
  };

  it("kayıtta nedeni söylenir", async () => {
    await render(<SignInScreen />);
    await press(t("signIn.noAccount"));
    mockAuth.signUp.mockResolvedValue({ data: {}, error: leaked });
    await type(t("signIn.email"), "can@ornek.com");
    await type(t("signIn.password"), "yeni-sifre-9");
    await press(t("signIn.signUp"));
    await show(t("authErrors.passwordLeaked"));
  });

  it("sıfırlamada oturum açıldığı için uyarı kutusu çıkar ve yeni şifre ekranına götürür", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<SignInScreen />);
    await press(t("signIn.forgotPassword"));
    await type(t("signIn.email"), "can@ornek.com");
    await press(t("signIn.sendCode"));
    await show(t("signIn.resetSent"));
    mockAuth.updateUser.mockResolvedValue({ data: {}, error: leaked });
    await type(t("signIn.code"), "12345678");
    await type(t("signIn.newPassword"), "yeni-sifre-9");
    await press(t("signIn.savePassword"));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, body, buttons] = alert.mock.calls[0];
    expect([title, body]).toEqual([t("authErrors.passwordNotChanged"), t("authErrors.passwordLeaked")]);
    buttons?.[1].onPress?.();
    expect(router.push).toHaveBeenCalledWith("/new-password");
    alert.mockRestore();
  });
});

describe("Google / Apple ile giriş", () => {
  it("iki düğme de görünür; basınca sağlayıcıyla giriş başlar", async () => {
    mockSignInWithProvider.mockResolvedValue("ok");
    await render(<SignInScreen />);
    press(t("signIn.continueGoogle"));
    await waitFor(() => expect(mockSignInWithProvider).toHaveBeenCalledWith("google"));
    press(t("signIn.continueApple"));
    await waitFor(() => expect(mockSignInWithProvider).toHaveBeenCalledWith("apple"));
  });

  it("Google düğmesinde resmi renkli G logosu var (marka kuralı)", async () => {
    await render(<SignInScreen />);
    expect(screen.getByTestId("google-g")).toBeTruthy();
  });

  it("giriş tamamlanamazsa hata yazar, vazgeçilirse yazmaz", async () => {
    mockSignInWithProvider.mockResolvedValueOnce("cancelled");
    await render(<SignInScreen />);
    press(t("signIn.continueGoogle"));
    await waitFor(() => expect(mockSignInWithProvider).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(t("signIn.oauthFailed"))).toBeNull();
    mockSignInWithProvider.mockResolvedValueOnce("error");
    press(t("signIn.continueGoogle"));
    expect(await screen.findByText(t("signIn.oauthFailed"))).toBeTruthy();
  });
});

describe("Kullanım Şartları onayı (Apple 1.2)", () => {
  beforeEach(() => AsyncStorage.clear());

  it("onaylanmadan e-postayla giriş yapılamaz; işaretleyince yapılır ve hatırlanır", async () => {
    await render(<SignInScreen />);
    await type(t("signIn.emailOrUsername"), "a@b.co");
    await type(t("signIn.password"), "Sifre123!");
    await press(t("signIn.signIn"));
    await show(t("signIn.mustAccept"));
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("terms-checkbox"));
    await press(t("signIn.signIn"));
    await waitFor(() => expect(mockAuth.signInWithPassword).toHaveBeenCalled());
    expect(await AsyncStorage.getItem("momenta.termsAccepted.v2")).toBe("1");
  });

  it("onaylanmadan Google / Apple ile giriş başlamaz", async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText(t("signIn.continueGoogle")));
    await show(t("signIn.mustAccept"));
    expect(mockSignInWithProvider).not.toHaveBeenCalled();
  });

  it("onay kutusu kayıt ekranında da var", async () => {
    await render(<SignInScreen />);
    await press(t("signIn.noAccount"));
    expect(screen.getByTestId("terms-checkbox")).toBeTruthy();
  });
});

describe("ekran düzeni", () => {
  it("form kaydırılabilir; kayıt ol bağlantısı her zaman erişilebilir", async () => {
    await render(<SignInScreen />);
    const scroll = screen.getByTestId("sign-in-scroll");
    expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
    // "Kayıt ol" bağlantısı kaydırılan içeriğin içinde (ekranın dışında kalıp ulaşılamaz olmasın).
    expect(screen.getByText(t("signIn.noAccount"))).toBeTruthy();
  });
});
