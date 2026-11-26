import * as Linking from "expo-linking";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { authErrorTr } from "@/lib/auth-errors";
import { supabase } from "@/lib/supabase";

type Mode = "signIn" | "signUp";

export default function SignInScreen() {
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError("E-posta ve şifre gerekli.");
      return;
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
    // E-posta onayı açıksa kayıttan sonra oturum gelmez.
    if (mode === "signUp" && !data.session) {
      setInfo(
        `Hesabın oluşturuldu! ${credentials.email} adresine gelen bağlantıyla onayladıktan sonra giriş yapabilirsin. ` +
          "Mail birkaç dakika içinde gelmezse spam klasörüne bak.",
      );
      setMode("signIn");
    }
    // Oturum açıldıysa AuthProvider bunu yakalar ve yönlendirme otomatik olur.
  }

  const isSignIn = mode === "signIn";

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.inner}>
        <Text style={styles.title}>Momenta</Text>
        <Text style={styles.subtitle}>
          {isSignIn ? "Tekrar hoş geldin." : "İzlediğin, oynadığın, okuduğun her şey tek yerde."}
        </Text>

        <View style={styles.form}>
          <TextField
            placeholder="E-posta"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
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
          <ErrorText>{error}</ErrorText>
          {info ? <Text style={styles.info}>{info}</Text> : null}
          <Button title={isSignIn ? "Giriş yap" : "Kayıt ol"} onPress={submit} loading={loading} />
          <Button
            variant="ghost"
            title={isSignIn ? "Hesabın yok mu? Kayıt ol" : "Zaten hesabın var mı? Giriş yap"}
            onPress={() => {
              setMode(isSignIn ? "signUp" : "signIn");
              setError(null);
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, padding: 24, justifyContent: "center" },
  title: { color: colors.text, fontSize: 40, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  form: { gap: 12, marginTop: 32 },
  info: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
});
