import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AccountSwitcher } from "@/components/account-switcher";
import { Captcha, captchaEnabled } from "@/components/captcha";
import { Button, ErrorText, TextField } from "@/components/form";

import { SocialSignIn } from "@/components/social-sign-in";
import { TermsConsent, useTermsAccepted } from "@/components/terms-consent";
import { colors } from "@/constants/colors";
import { LOGO_MARK } from "@/constants/logo";
import { fonts } from "@/constants/fonts";
import { authErrorTr, isLeakedPassword } from "@/lib/auth-errors";
import { signOutOtherDevices } from "@/lib/sessions";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

/** forgot: e-posta gir, kod iste; reset: koddan sonra yeni şifre. */
type Mode = "signIn" | "signUp" | "verify" | "forgot" | "reset";

/** Şifre kuralları (kayıt): en az 8 karakter, harf ve rakam; çok yaygın şifreler olmaz. */
const passwordRules = (): { label: string; problem: string; ok: (p: string) => boolean }[] => [
  { label: t("signIn.ruleLength"), problem: t("signIn.ruleLengthProblem"), ok: (p) => p.length >= 8 },
  { label: t("signIn.ruleLetter"), problem: t("signIn.ruleLetterProblem"), ok: (p) => /\p{L}/u.test(p) },
  { label: t("signIn.ruleDigit"), problem: t("signIn.ruleDigitProblem"), ok: (p) => /\d/.test(p) },
];
const COMMON = ["12345678", "password", "qwerty123", "11111111", "sifre123", "parola123", "123456789", "abc12345"];

function passwordProblem(p: string): string | null {
  const failed = passwordRules().find((r) => !r.ok(p));
  if (failed) return failed.problem;
  if (COMMON.includes(p.toLowerCase())) return t("signIn.passwordCommon");
  return null;
}

export default function SignInScreen() {
  const { addingAccount, setAddingAccount } = useAuth();
  const [mode, setMode] = useState<Mode>("signIn");
  // Kullanım Şartları onayı: girişten ve kayıttan önce zorunlu (Apple 1.2).
  const [accepted, setAccepted] = useTermsAccepted();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  // Bot koruması (Turnstile): jeton tek kullanımlık; her auth isteğinden sonra bileşen yenilenir.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const captcha = captchaEnabled && captchaToken ? { captchaToken } : {};
  const captchaMissing = () => {
    if (captchaEnabled && !captchaToken) {
      setError(t("signIn.captchaWait"));
      return true;
    }
    return false;
  };
  const renewCaptcha = () => {
    if (!captchaEnabled) return;
    setCaptchaToken(null);
    setCaptchaKey((k) => k + 1);
  };

  // Kayıttan sonra e-postadaki kodla doğrulama (Supabase ayarına göre 6–10 hane; şu an 8). Link başka cihazda/tarayıcıda açılınca
  // (ör. bilgisayardaki e-posta) uygulamaya dönemediği için kod her yerde çalışan yol.
  async function verify() {
    setError(null);
    if (!/^\d{6,10}$/.test(code.trim())) {
      setError(t("signIn.codeIncomplete"));
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "signup" });
    setLoading(false);
    if (error) setError(t("signIn.codeInvalid"));
    // Başarılıysa oturum açılır; AuthProvider kullanıcı adı ekranına yönlendirir.
  }

  async function resend() {
    setError(null);
    if (captchaMissing()) return;
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim(), options: captcha });
    renewCaptcha();
    // Supabase, hesap zaten doğrulanmışsa güvenlik gereği hata vermez ve mail göndermez.
    setInfo(error ? null : t("signIn.codeResent"));
    if (error) setError(authErrorTr(error.message));
  }

  async function submit() {
    setError(null);
    setInfo(null);
    if (!accepted) {
      setError(t("signIn.mustAccept"));
      return;
    }
    if (!email.trim() || !password) {
      setError(mode === "signIn" ? t("signIn.credentialsRequiredSignIn") : t("signIn.credentialsRequired"));
      return;
    }
    // Girişte "@" yoksa kullanıcı adı: e-postayı sunucu bulur ve oturumu açar.
    const byUsername = mode === "signIn" && (!email.includes("@") || email.trim().startsWith("@"));
    if (byUsername) {
      if (captchaMissing()) return;
      setLoading(true);
      const { data, error: fnError } = await supabase.functions.invoke<{
        access_token?: string;
        refresh_token?: string;
        error?: string;
      }>("username-login", { body: { username: email.trim(), password, captchaToken } });
      renewCaptcha();
      if (data?.access_token && data.refresh_token) {
        const { error: sErr } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        });
        setLoading(false);
        if (sErr) setError(authErrorTr(sErr.message));
        return;
      }
      let message = t("signIn.badUsernameOrPassword");
      try {
        const ctx = (fnError as { context?: Response } | null)?.context;
        const parsed = ctx ? await ctx.json() : data;
        if (parsed?.error) message = parsed.error;
      } catch {
        // varsayılan mesaj
      }
      setLoading(false);
      setError(message);
      return;
    }
    if (mode === "signUp") {
      const problem = passwordProblem(password);
      if (problem) {
        setError(problem);
        return;
      }
    }
    if (captchaMissing()) return;
    setLoading(true);
    const credentials = { email: email.trim(), password };
    const { data, error } =
      mode === "signIn"
        ? await supabase.auth.signInWithPassword({ ...credentials, options: captcha })
        : await supabase.auth.signUp({
            ...credentials,
            // Onay linki uygulamayı açsın (Expo Go'da exp://…, kurulu uygulamada momenta://…).
            options: { emailRedirectTo: Linking.createURL("auth-callback"), ...captcha },
          });
    setLoading(false);
    renewCaptcha();

    if (error) {
      // Onaylanmamış hesapla giriş denenirse doğrudan kod ekranına geç.
      if (mode === "signIn" && /email not confirmed/i.test(error.message)) {
        setInfo(t("signIn.notVerifiedYet"));
        setMode("verify");
        return;
      }
      setError(authErrorTr(error));
      return;
    }
    // Supabase, e-posta zaten kayıtlıysa güvenlik gereği hata döndürmez ve mail göndermez;
    // bunun yerine kimliği (identities) boş sahte bir kullanıcı döner. Bunu yakalayıp söyle.
    if (mode === "signUp" && data.user && data.user.identities?.length === 0) {
      setError(t("signIn.alreadyHasAccount"));
      setMode("signIn");
      return;
    }
    // E-posta onayı açıksa kayıttan sonra oturum gelmez: kod ekranına geç.
    if (mode === "signUp" && !data.session) {
      setInfo(t("signIn.verificationSent", { email: credentials.email }));
      setMode("verify");
    }
    // Oturum açıldıysa AuthProvider bunu yakalar ve yönlendirme otomatik olur.
  }

  // Şifremi unuttum: e-postaya kod (ve bağlantı) gider; kodla doğrulanınca yeni şifre kaydedilir.
  async function sendReset() {
    setError(null);
    setInfo(null);
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail)) {
      setError(t("signIn.forgotEnterEmail"));
      return;
    }
    if (captchaMissing()) return;
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(mail, {
      redirectTo: Linking.createURL("auth-callback", { queryParams: { type: "recovery" } }),
      ...captcha,
    });
    setLoading(false);
    renewCaptcha();
    if (error) {
      setError(authErrorTr(error.message));
      return;
    }
    setCode("");
    setPassword("");
    setMode("reset");
    setInfo(t("signIn.resetSent"));
  }

  async function saveNewPassword() {
    setError(null);
    if (!/^\d{6,10}$/.test(code.trim())) {
      setError(t("signIn.codeIncompleteShort"));
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    const { error: otpError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "recovery",
    });
    if (otpError) {
      setLoading(false);
      setError(t("signIn.codeInvalid"));
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (!error) await signOutOtherDevices().catch(() => {});
    setLoading(false);
    if (error) {
      // Kod kabul edildi, oturum açıldı: bu ekran kapanır, hata burada kalsa görülmezdi. Kod da artık geçersiz;
      // yeni şifre uygulamanın içindeki ekrandan seçilir.
      Alert.alert(
        t("authErrors.passwordNotChanged"),
        authErrorTr(error),
        isLeakedPassword(error)
          ? [
              { text: t("common.cancel"), style: "cancel" },
              { text: t("authErrors.chooseAnother"), onPress: () => router.push("/new-password") },
            ]
          : undefined,
      );
    }
    // Oturum açık: AuthProvider uygulamaya yönlendirir.
  }

  const backToSignIn = () => {
    setMode("signIn");
    setError(null);
    setInfo(null);
  };

  const isSignIn = mode === "signIn";

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {/* Şart onayı ve sosyal girişle form telefondan uzun: kaydırılmazsa en alttaki "Kayıt ol" görünmüyordu. */}
        <ScrollView
          testID="sign-in-scroll"
          contentContainerStyle={styles.inner}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Image source={LOGO_MARK} style={styles.logo} contentFit="contain" />
          <Text style={styles.title}>Momenta</Text>
          <Text style={styles.slogan}>{t("signIn.slogan")}</Text>
          <Text style={styles.subtitle}>{isSignIn ? t("signIn.welcomeBack") : t("signIn.tagline")}</Text>

          {mode === "forgot" || mode === "reset" ? (
            <View style={styles.form}>
              <Text style={styles.info}>
                {mode === "forgot" ? t("signIn.forgotLead") : (info ?? t("signIn.resetLead"))}
              </Text>
              {mode === "forgot" ? (
                <TextField
                  placeholder={t("signIn.email")}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  value={email}
                  onChangeText={setEmail}
                  onSubmitEditing={sendReset}
                />
              ) : (
                <>
                  <TextField
                    placeholder={t("signIn.code")}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="one-time-code"
                    maxLength={10}
                    value={code}
                    onChangeText={setCode}
                    style={styles.code}
                  />
                  <TextField
                    placeholder={t("signIn.newPassword")}
                    secureTextEntry
                    autoComplete="new-password"
                    textContentType="newPassword"
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={saveNewPassword}
                  />
                  {password ? (
                    <View style={styles.rules}>
                      {passwordRules().map((r) => (
                        <Text key={r.label} style={[styles.rule, r.ok(password) && styles.ruleOk]}>
                          {r.ok(password) ? "✓" : "•"} {r.label}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </>
              )}
              {mode === "forgot" ? <Captcha key={captchaKey} onToken={setCaptchaToken} /> : null}
              <ErrorText>{error}</ErrorText>
              {mode === "forgot" ? (
                <Button title={t("signIn.sendCode")} onPress={sendReset} loading={loading} />
              ) : (
                <>
                  <Button title={t("signIn.savePassword")} onPress={saveNewPassword} loading={loading} />
                  <Button variant="ghost" title={t("signIn.resendCode")} onPress={sendReset} />
                </>
              )}
              <Button variant="ghost" title={t("signIn.backToSignIn")} onPress={backToSignIn} />
            </View>
          ) : mode === "verify" ? (
            <View style={styles.form}>
              {info ? <Text style={styles.info}>{info}</Text> : null}
              <TextField
                placeholder={t("signIn.codePlaceholder")}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={10}
                value={code}
                onChangeText={setCode}
                onSubmitEditing={verify}
                style={styles.code}
              />
              <ErrorText>{error}</ErrorText>
              <Button title={t("signIn.verify")} onPress={verify} loading={loading} />
              <Button variant="ghost" title={t("signIn.resendCode")} onPress={resend} />
              <Button
                variant="ghost"
                title={t("signIn.backToSignIn")}
                onPress={() => {
                  setMode("signIn");
                  setError(null);
                  setInfo(null);
                }}
              />
            </View>
          ) : (
            <View style={styles.form}>
              {isSignIn ? <AccountSwitcher /> : null}
              {addingAccount ? (
                <Button variant="ghost" title={t("signIn.cancelAddAccount")} onPress={() => setAddingAccount(false)} />
              ) : null}
              <TextField
                testID="auth-email"
                placeholder={isSignIn ? t("signIn.emailOrUsername") : t("signIn.email")}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={isSignIn ? "username" : "email"}
                textContentType={isSignIn ? "username" : "emailAddress"}
                value={email}
                onChangeText={setEmail}
              />
              <TextField
                testID="auth-password"
                placeholder={t("signIn.password")}
                secureTextEntry
                autoComplete={isSignIn ? "current-password" : "new-password"}
                textContentType={isSignIn ? "password" : "newPassword"}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={submit}
              />
              {!isSignIn && password ? (
                <View style={styles.rules}>
                  {passwordRules().map((r) => (
                    <Text key={r.label} style={[styles.rule, r.ok(password) && styles.ruleOk]}>
                      {r.ok(password) ? "✓" : "•"} {r.label}
                    </Text>
                  ))}
                </View>
              ) : null}
              <Captcha key={captchaKey} onToken={setCaptchaToken} />
              <ErrorText>{error}</ErrorText>
              {info ? <Text style={styles.info}>{info}</Text> : null}
              <TermsConsent accepted={accepted} onChange={setAccepted} />
              <Button
                testID="auth-submit"
                title={isSignIn ? t("signIn.signIn") : t("signIn.signUp")}
                onPress={submit}
                loading={loading}
              />
              {isSignIn ? (
                <Button
                  variant="ghost"
                  title={t("signIn.forgotPassword")}
                  onPress={() => {
                    setMode("forgot");
                    setError(null);
                    setInfo(null);
                    if (!email.includes("@")) setEmail("");
                  }}
                />
              ) : null}
              <SocialSignIn accepted={accepted} />
              <Button
                variant="ghost"
                title={isSignIn ? t("signIn.noAccount") : t("signIn.haveAccount")}
                onPress={() => {
                  setMode(isSignIn ? "signUp" : "signIn");
                  setError(null);
                }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rules: { gap: 2, paddingHorizontal: 4 },
  rule: { color: colors.textMuted, fontSize: 12 },
  ruleOk: { color: colors.ok },
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  // Bilgisayarda form ekran boyunca uzamasın. Kısa formda ortada durur, uzunsa kaydırılır.
  inner: { flexGrow: 1, padding: 24, justifyContent: "center", width: "100%", maxWidth: 480, alignSelf: "center" },
  logo: { width: 96, height: 96, marginLeft: -12, marginBottom: 4 },
  title: { color: colors.text, fontSize: 40, fontFamily: fonts.display },
  slogan: { color: colors.accent, fontSize: 13, fontWeight: "700", letterSpacing: 0.5, marginTop: 2 },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  form: { gap: 12, marginTop: 32 },
  info: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  code: { fontSize: 24, letterSpacing: 8, textAlign: "center" },
});
