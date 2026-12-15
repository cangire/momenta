import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { ErrorText } from "@/components/form";
import { LegalLink } from "@/components/legal-links";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { type OAuthProvider, signInWithProvider } from "@/lib/oauth";

/** Giriş ekranında "Google ile devam et" / "Apple ile devam et" ve kapsadığı onay metni. */
export function SocialSignIn() {
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async (provider: OAuthProvider) => {
    setError(null);
    setBusy(provider);
    try {
      const result = await signInWithProvider(provider);
      if (result === "error") setError(t("signIn.oauthFailed"));
    } catch {
      setError(t("signIn.oauthFailed"));
    } finally {
      // Web'de sayfa yönlenir; telefonda oturum açılınca AuthProvider uygulamaya geçirir.
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.dividerRow}>
        <View style={styles.line} />
        <Text style={styles.or}>{t("signIn.or")}</Text>
        <View style={styles.line} />
      </View>
      {/* App Store kuralı: Google ile giriş varsa Apple ile giriş de sunulur; Apple düğmesi siyah / beyaz. */}
      {Platform.OS === "ios" ? <ProviderButton provider="apple" busy={busy} onPress={start} /> : null}
      <ProviderButton provider="google" busy={busy} onPress={start} />
      {Platform.OS !== "ios" ? <ProviderButton provider="apple" busy={busy} onPress={start} /> : null}
      <ErrorText>{error}</ErrorText>
      <Text style={styles.consent}>
        {t("signIn.oauthConsentA")}
        <LegalLink doc="terms" />
        {t("signIn.consentB")}
        <LegalLink doc="privacy" />
        {t("signIn.consentC")}
        <LegalLink doc="kvkk" />
        {t("signIn.consentD")}
      </Text>
    </View>
  );
}

function ProviderButton({
  provider,
  busy,
  onPress,
}: {
  provider: OAuthProvider;
  busy: OAuthProvider | null;
  onPress: (p: OAuthProvider) => void;
}) {
  const apple = provider === "apple";
  const fg = apple ? "#000000" : "#1F1F1F";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={apple ? t("signIn.continueApple") : t("signIn.continueGoogle")}
      disabled={busy !== null}
      onPress={() => onPress(provider)}
      style={({ pressed }) => [styles.button, (pressed || busy === provider) && { opacity: 0.7 }]}
    >
      {busy === provider ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {apple ? (
            <Ionicons name="logo-apple" size={18} color={fg} />
          ) : (
            // Google marka kuralı: düğmede resmi dört renkli "G" (tek renkli simge değil).
            <Image
              testID="google-g"
              source={GOOGLE_G}
              style={styles.googleG}
              contentFit="contain"
              accessibilityIgnoresInvertColors
            />
          )}
          <Text style={[styles.buttonText, { color: fg }]}>
            {apple ? t("signIn.continueApple") : t("signIn.continueGoogle")}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const GOOGLE_G = require("../../assets/images/google-g.svg");

const styles = StyleSheet.create({
  wrap: { gap: 10, marginTop: 4 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 4 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  or: { color: colors.textMuted, fontSize: 13 },
  // Google ve Apple'ın açık tema düğmeleri: beyaz zemin, koyu yazı.
  button: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#DADCE0",
  },
  buttonInner: { flexDirection: "row", alignItems: "center", gap: 10 },
  buttonText: { fontSize: 16, fontWeight: "600" },
  googleG: { width: 18, height: 18 },
  consent: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: "center" },
});
