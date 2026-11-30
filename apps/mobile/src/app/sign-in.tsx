import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AccountSwitcher } from "@/components/account-switcher";
import { Button, ErrorText, TextField } from "@/components/form";
import { LegalLink } from "@/components/legal-links";
import { colors } from "@/constants/colors";
import { authErrorTr } from "@/lib/auth-errors";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

/** forgot: e-posta gir, kod iste; reset: koddan sonra yeni şifre. */
type Mode = "signIn" | "signUp" | "verify" | "forgot" | "reset";

/** Şifre kuralları (kayıt): en az 8 karakter, harf ve rakam; çok yaygın şifreler olmaz. */
const PASSWORD_RULES: { label: string; ok: (p: string) => boolean }[] = [
  { label: "En az 8 karakter", ok: (p) => p.length >= 8 },
  { label: "Harf içeriyor", ok: (p) => /\p{L}/u.test(p) },
  { label: "Rakam içeriyor", ok: (p) => /\d/.test(p) },
];
const COMMON = ["12345678", "password", "qwerty123", "11111111", "sifre123", "parola123", "123456789", "abc12345"];

function passwordProblem(p: string): string | null {
  const failed = PASSWORD_RULES.find((r) => !r.ok(p));
  if (failed) return `Şifre: ${failed.label.toLocaleLowerCase("tr")} olmalı.`;
  if (COMMON.includes(p.toLowerCase())) return "Bu şifre çok yaygın; daha güçlü bir şifre seç.";
  return null;
}

export default function SignInScreen() {
  const { addingAccount, setAddingAccount } = useAuth();
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [code, setCode] = useState("");

  // Kayıttan sonra e-postadaki kodla doğrulama (Supabase ayarına göre 6–10 hane; şu an 8). Link başka cihazda/tarayıcıda açılınca
  // (ör. bilgisayardaki e-posta) uygulamaya dönemediği için kod her yerde çalışan yol.
  async function verify() {
    setError(null);
    if (!/^\d{6,10}$/.test(code.trim())) {
      setError("E-postadaki doğrulama kodunu eksiksiz gir.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "signup" });
    setLoading(false);
    if (error) setError("Kod geçersiz ya da süresi dolmuş. Yeni kod iste.");
    // Başarılıysa oturum açılır; AuthProvider kullanıcı adı ekranına yönlendirir.
  }

  async function resend() {
    setError(null);
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim() });
    // Supabase, hesap zaten doğrulanmışsa güvenlik gereği hata vermez ve mail göndermez.
    setInfo(
      error
        ? null
        : "Yeni kod istendi. Birkaç dakika içinde gelmezse hesabın zaten doğrulanmış olabilir: " +
            "'Giriş ekranına dön' deyip şifrenle giriş yap.",
    );
    if (error) setError(authErrorTr(error.message));
  }

  async function submit() {
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError(mode === "signIn" ? "Kullanıcı adı / e-posta ve şifre gerekli." : "E-posta ve şifre gerekli.");
      return;
    }
    // Girişte "@" yoksa kullanıcı adı: e-postayı sunucu bulur ve oturumu açar.
    const byUsername = mode === "signIn" && (!email.includes("@") || email.trim().startsWith("@"));
    if (byUsername) {
      setLoading(true);
      const { data, error: fnError } = await supabase.functions.invoke<{
        access_token?: string;
        refresh_token?: string;
        error?: string;
      }>("username-login", { body: { username: email.trim(), password } });
      if (data?.access_token && data.refresh_token) {
        const { error: sErr } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        });
        setLoading(false);
        if (sErr) setError(authErrorTr(sErr.message));
        return;
      }
      let message = "Kullanıcı adı ya da şifre hatalı.";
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
    setLoading(true);
    const credentials = { email: email.trim(), password };
    const { data, error } =
      mode === "signIn"
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp({
            ...credentials,
            // Onay linki uygulamayı açsın (Expo Go'da exp://…, kurulu uygulamada momenta://…).
            options: { emailRedirectTo: Linking.createURL("auth-callback") },
          });
    setLoading(false);

    if (error) {
      // Onaylanmamış hesapla giriş denenirse doğrudan kod ekranına geç.
      if (mode === "signIn" && /email not confirmed/i.test(error.message)) {
        setInfo("E-postanı henüz doğrulamadın. Gelen kodu gir ya da yeni kod iste.");
        setMode("verify");
        return;
      }
      setError(authErrorTr(error.message));
      return;
    }
    // Supabase, e-posta zaten kayıtlıysa güvenlik gereği hata döndürmez ve mail göndermez;
    // bunun yerine kimliği (identities) boş sahte bir kullanıcı döner. Bunu yakalayıp söyle.
    if (mode === "signUp" && data.user && data.user.identities?.length === 0) {
      setError("Bu e-posta ile zaten bir hesap var. Giriş yap ya da başka bir e-posta dene.");
      setMode("signIn");
      return;
    }
    // E-posta onayı açıksa kayıttan sonra oturum gelmez: kod ekranına geç.
    if (mode === "signUp" && !data.session) {
      setInfo(
        `${credentials.email} adresine bir doğrulama e-postası gönderdik. E-postadaki bağlantıya bu telefonda ` +
          "dokun ya da e-postadaki doğrulama kodunu aşağıya gir. Gelmezse spam klasörüne bak.",
      );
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
      setError("Hesabının e-posta adresini yaz.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(mail, {
      redirectTo: Linking.createURL("auth-callback", { queryParams: { type: "recovery" } }),
    });
    setLoading(false);
    if (error) {
      setError(authErrorTr(error.message));
      return;
    }
    setCode("");
    setPassword("");
    setMode("reset");
    setInfo("Bu adres kayıtlıysa şifre sıfırlama kodu gönderdik. Kodu ve yeni şifreni yaz.");
  }

  async function saveNewPassword() {
    setError(null);
    if (!/^\d{6,10}$/.test(code.trim())) {
      setError("E-postadaki kodu eksiksiz gir.");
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
      setError("Kod geçersiz ya da süresi dolmuş. Yeni kod iste.");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) setError(authErrorTr(error.message));
    // Başarılıysa oturum açık: AuthProvider uygulamaya yönlendirir.
  }

  const backToSignIn = () => {
    setMode("signIn");
    setError(null);
    setInfo(null);
  };

  const isSignIn = mode === "signIn";

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.inner}>
        <Image source={require("@/assets/images/logo-mark.png")} style={styles.logo} contentFit="contain" />
        <Text style={styles.title}>Momenta</Text>
        <Text style={styles.slogan}>Every Interest. Every Moment.</Text>
        <Text style={styles.subtitle}>
          {isSignIn ? "Tekrar hoş geldin." : "İzlediğin, oynadığın, okuduğun her şey tek yerde."}
        </Text>

        {mode === "forgot" || mode === "reset" ? (
          <View style={styles.form}>
            <Text style={styles.info}>
              {mode === "forgot"
                ? "Hesabının e-posta adresini yaz; şifreni yenilemen için bir kod gönderelim."
                : (info ?? "E-postadaki kodu ve yeni şifreni yaz.")}
            </Text>
            {mode === "forgot" ? (
              <TextField
                placeholder="E-posta"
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
                  placeholder="Kod"
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={code}
                  onChangeText={setCode}
                  style={styles.code}
                />
                <TextField
                  placeholder="Yeni şifre"
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={saveNewPassword}
                />
                {password ? (
                  <View style={styles.rules}>
                    {PASSWORD_RULES.map((r) => (
                      <Text key={r.label} style={[styles.rule, r.ok(password) && styles.ruleOk]}>
                        {r.ok(password) ? "✓" : "•"} {r.label}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </>
            )}
            <ErrorText>{error}</ErrorText>
            {mode === "forgot" ? (
              <Button title="Kod gönder" onPress={sendReset} loading={loading} />
            ) : (
              <>
                <Button title="Şifreyi kaydet" onPress={saveNewPassword} loading={loading} />
                <Button variant="ghost" title="Kodu tekrar gönder" onPress={sendReset} />
              </>
            )}
            <Button variant="ghost" title="Giriş ekranına dön" onPress={backToSignIn} />
          </View>
        ) : mode === "verify" ? (
          <View style={styles.form}>
            {info ? <Text style={styles.info}>{info}</Text> : null}
            <TextField
              placeholder="Doğrulama kodu"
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
            <Button title="Doğrula" onPress={verify} loading={loading} />
            <Button variant="ghost" title="Kodu tekrar gönder" onPress={resend} />
            <Button
              variant="ghost"
              title="Giriş ekranına dön"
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
              <Button variant="ghost" title="Vazgeç, önceki hesaba dön" onPress={() => setAddingAccount(false)} />
            ) : null}
            <TextField
              placeholder={isSignIn ? "E-posta ya da kullanıcı adı" : "E-posta"}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={isSignIn ? "username" : "email"}
              textContentType={isSignIn ? "username" : "emailAddress"}
              value={email}
              onChangeText={setEmail}
            />
            <TextField
              placeholder="Şifre"
              secureTextEntry
              autoComplete={isSignIn ? "current-password" : "new-password"}
              textContentType={isSignIn ? "password" : "newPassword"}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={submit}
            />
            {!isSignIn && password ? (
              <View style={styles.rules}>
                {PASSWORD_RULES.map((r) => (
                  <Text key={r.label} style={[styles.rule, r.ok(password) && styles.ruleOk]}>
                    {r.ok(password) ? "✓" : "•"} {r.label}
                  </Text>
                ))}
              </View>
            ) : null}
            <ErrorText>{error}</ErrorText>
            {info ? <Text style={styles.info}>{info}</Text> : null}
            <Button title={isSignIn ? "Giriş yap" : "Kayıt ol"} onPress={submit} loading={loading} />
            {!isSignIn ? (
              <Text style={styles.consent}>
                {"Kayıt olarak "}
                <LegalLink doc="terms" />
                {"'nı kabul etmiş ve "}
                <LegalLink doc="privacy" />
                {" ile "}
                <LegalLink doc="kvkk" />
                {"'ni okumuş olursun."}
              </Text>
            ) : null}
            {isSignIn ? (
              <Button
                variant="ghost"
                title="Şifremi unuttum"
                onPress={() => {
                  setMode("forgot");
                  setError(null);
                  setInfo(null);
                  if (!email.includes("@")) setEmail("");
                }}
              />
            ) : null}
            <Button
              variant="ghost"
              title={isSignIn ? "Hesabın yok mu? Kayıt ol" : "Zaten hesabın var mı? Giriş yap"}
              onPress={() => {
                setMode(isSignIn ? "signUp" : "signIn");
                setError(null);
              }}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rules: { gap: 2, paddingHorizontal: 4 },
  rule: { color: colors.textMuted, fontSize: 12 },
  ruleOk: { color: "#22C55E" },
  container: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, padding: 24, justifyContent: "center" },
  logo: { width: 96, height: 96, marginLeft: -12, marginBottom: 4 },
  title: { color: colors.text, fontSize: 40, fontWeight: "800" },
  slogan: { color: colors.accent, fontSize: 13, fontWeight: "700", letterSpacing: 0.5, marginTop: 2 },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  form: { gap: 12, marginTop: 32 },
  info: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  consent: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: "center" },
  code: { fontSize: 24, letterSpacing: 8, textAlign: "center" },
});
