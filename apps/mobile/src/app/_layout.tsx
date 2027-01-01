import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { useFonts } from "expo-font";
import * as Linking from "expo-linking";
import { Stack, useRouter, useSegments } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, AppState, Platform, Share, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { preloadMemeFonts } from "@/lib/meme-fonts";
import { applySystemTheme } from "@/lib/theme";
import { lockPortrait } from "@/lib/orientation";
import { initSentry, Sentry, setSentryUser } from "@/lib/sentry";
import { isSupabaseConfigured } from "@/lib/supabase";
import { flushEvents, screenEventName, trackDailyOpen, trackEvent } from "@/lib/usage";
import { t } from "@/lib/i18n";
import { AuthProvider, useAuth } from "@/providers/auth-provider";
import { useWideWeb, WIDE_MAX_WIDTH } from "@/lib/wide-web";
import { firstRouteTarget, guestLinkPath, keepsFirstLink, needsGuestSignIn, signedInHome, signedInRedirect, signInRedirect } from "@/lib/auth-route";
import { LocaleProvider } from "@/providers/locale-provider";
import { useShakeToFeedback } from "@/lib/shake";
import { useWidgetSync } from "@/lib/widget-sync";
import { installStaleBundleReload } from "@/lib/stale-bundle";
import { installWebAlert } from "@/lib/web-alert";
import { installWebShare } from "@/lib/web-share";

initSentry();
// Web yayınından sonra açık kalmış sekme eski sayfa dosyasını bulamazsa bir kez yenilenir.
if (Platform.OS === "web" && typeof window !== "undefined" && !__DEV__) installStaleBundleReload();
// Alert.alert ve Share.share webde boş / desteksiz: tarayıcının pencereleri ve panoya kopyalama (lib/web-*.ts).
if (Platform.OS === "web" && typeof window !== "undefined") {
  installWebAlert(Alert);
  installWebShare(Share);
}
preloadMemeFonts();
applySystemTheme(colors.bg);

function RootNavigator() {
  const { loading, session, profile, addingAccount } = useAuth();
  // Ana ekran widget'ı: oturum açılınca / kapanınca ve uygulama arka plana geçerken güncellenir.
  useWidgetSync(loading ? undefined : session && profile ? session.user.id : null);
  // Sallayınca geri bildirim (yalnızca oturum açıkken; yeni derlemede).
  useShakeToFeedback(!!session && !!profile);

  useEffect(() => {
    setSentryUser(session?.user.id ?? null);
  }, [session?.user.id]);

  // Kişisel veri içermeyen günlük açılış sayacı (cihaz başına günde bir; ön plana her dönüşte kontrol).
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    trackDailyOpen().catch(() => {});
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") trackDailyOpen().catch(() => {});
      else if (s === "background") void flushEvents();
    });
    return () => sub.remove();
  }, []);

  // Telefon dikey başlar, tabletin yönü serbesttir.
  useEffect(() => {
    if (Platform.OS !== "web") {
      lockPortrait();
    }
  }, []);

  // Yaş kapısı: (app) korumalı olunca Expo Router ilk erişilebilir ekrana (gizlilik sayfası) düşüyordu;
  // doğrudan yaş ekranına gönder. Yasal metinler kapıdayken de açılabilsin.
  const router = useRouter();
  const segments = useSegments();
  const gateAge =
    !loading &&
    session !== null &&
    !addingAccount &&
    profile !== null &&
    (profile.age_band === null || profile.age_band === "under13");
  // Kişisel veri içermeyen ekran sayacı (yalnızca ekran şablonu, ör. `screen:media/[id]`; kimlik ya da içerik yok).
  const screen = screenEventName(segments);
  useEffect(() => {
    trackEvent(screen);
  }, [screen]);

  useEffect(() => {
    if (gateAge && !AGE_FREE.includes(segments[0] ?? "")) router.replace("/age-check");
  }, [gateAge, segments, router]);

  // İlk açılış: korumalı ana sayfaya gidilemeyince Expo Router erişilebilir ilk ekrana (ör. KVKK metni) düşüyordu;
  // geri düğmesi olmadığı için uygulama "açılmıyor" gibi görünüyordu (App Review, 2026-12-05). Oturum yoksa giriş
  // ekranına; oturum açık ama kullanıcı adı / yaş eksikse o ekrana (Google ile açılan yeni hesap, 2026-12-15) gönder.
  // Bağlantıyla açıldıysa (ör. /kvkk; bkz. keepsFirstLink) dokunma. Yalnızca bir kez, ilk yüklemede.
  const firstRoute = useRef(true);
  const signInPending = useRef(false);
  const homePending = useRef(false);
  const signedOut = !loading && (session === null || addingAccount);
  const hasProfileNow = profile !== null;
  const needsAgeNow = hasProfileNow && (profile.age_band === null || profile.age_band === "under13");
  useEffect(() => {
    if (loading || !firstRoute.current) return;
    firstRoute.current = false;
    const target = firstRouteTarget(signedOut, hasProfileNow, needsAgeNow, segments[0]);
    if (!target) return;
    const go = () => {
      if (signedOut) signInPending.current = true;
      else homePending.current = true;
      router.replace(target as never);
    };
    Linking.getInitialURL().then((url) => {
      const path = url ? (guestLinkPath(url) ?? Linking.parse(url).path) : null;
      if (!keepsFirstLink(signedOut, path)) go();
    }, go);
  }, [loading, signedOut, hasProfileNow, needsAgeNow, segments, router]);

  // Uygulama açıkken gelen bağlantı ilk açılış efektinden geçmez. Korumalı ekran
  // kaldırılınca yönlendiricinin ilk herkese açık belgeye düşmesini engelle.
  useEffect(() => {
    if (!signedOut || Platform.OS === "web") return;
    const subscription = Linking.addEventListener("url", ({ url }) => {
      if (!needsGuestSignIn(url)) return;
      signInPending.current = true;
      router.replace("/sign-in");
    });
    return () => subscription.remove();
  }, [router, signedOut]);

  // Çıkış yapınca (ya da hesap eklerken) da aynı sorun: korumalı ekranlar kapanınca erişilebilir ilk ekrana (KVKK
  // metni) düşülüyordu. Oturum kapandığı anda giriş ekranına gönder.
  // null: oturum henüz okunmadı. İlk okumada "oturum yok" bir çıkış değildir; öyle sayılınca /privacy gibi herkese açık
  // sayfalar da giriş ekranına atılıyordu. İlk açılışı yukarıdaki efekt yönetir.
  const wasSignedOut = useRef<boolean | null>(null);
  useEffect(() => {
    if (loading) return;
    const r = signInRedirect(signInPending.current, wasSignedOut.current ?? signedOut, signedOut, segments[0]);
    wasSignedOut.current = signedOut;
    signInPending.current = r.pending;
    if (r.go) router.replace("/sign-in");
  }, [loading, signedOut, segments, router]);

  // Oturum açıkken gidilecek ekran değişince (giriş, kullanıcı adı seçildi, yaş doğrulandı, profil bir an okunamayıp geri
  // geldi) önceki ekran kapanır ve erişilebilir ilk ekrana (KVKK metni) düşülüyordu: doğru ekrana gönder.
  const lastHome = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (signedOut) {
      lastHome.current = "sign-in";
      homePending.current = false;
      return;
    }
    const home = signedInHome(hasProfileNow, needsAgeNow);
    const changed = lastHome.current !== null && lastHome.current !== home.segment;
    lastHome.current = home.segment;
    const r = signedInRedirect(homePending.current, changed, true, segments[0], home.segment);
    homePending.current = r.pending;
    if (r.go) router.replace(home.href as never);
  }, [loading, signedOut, hasProfileNow, needsAgeNow, segments, router]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  // Hesap eklerken mevcut oturum açık kalır ama giriş ekranı gösterilir.
  const signedIn = session !== null && !addingAccount;
  const hasProfile = profile !== null;
  // Yaş kapısı: doğrulanmamış (null) ya da 13 yaş altı. undefined = sunucudan okunamadı, kapı gösterilmez.
  const needsAge = hasProfile && (profile.age_band === null || profile.age_band === "under13");

  // Stack.Protected: guard false olduğunda o ekranlara gidilemez,
  // Expo Router kullanıcıyı erişebildiği ilk ekrana yönlendirir.
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        {/* Onay linki yalnızca oturum yokken anlamlı; oturum açılınca guard kullanıcıyı içeri alır. */}
        <Stack.Screen name="auth-callback" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !hasProfile}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && needsAge}>
        <Stack.Screen name="age-check" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasProfile && !needsAge}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

/** Yaş kapısındayken de açılabilen ekranlar (yasal metinler). */
const AGE_FREE = ["age-check", "legal", "privacy", "terms", "kvkk", "delete-account"];

function RootLayout() {
  // Başlık yazı tipi paketle gelir; telefonda ilk ekran onunla açılsın. Yüklenemezse sistem yazı tipiyle devam edilir.
  // Webde beklenmez (tarayıcı yazı tipini sonradan yerleştirir).
  const [fontsLoaded, fontsError] = useFonts({ [fonts.display]: BricolageGrotesque_800ExtraBold });
  if (!isSupabaseConfigured) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t("root.notConfiguredTitle")}</Text>
        <Text style={styles.body}>{t("root.notConfiguredBody")}</Text>
      </View>
    );
  }

  if (!fontsLoaded && !fontsError && Platform.OS !== "web") return <View style={styles.center} />;

  return (
    <LocaleProvider>
      <AuthProvider>
        <WideFrame>
          <RootNavigator />
        </WideFrame>
      </AuthProvider>
    </LocaleProvider>
  );
}

/** Bilgisayarda (geniş web penceresi) uygulama ortada, en fazla WIDE_MAX_WIDTH genişlikte; telefonda etkisiz. */
function WideFrame({ children }: { children: React.ReactNode }) {
  const wide = useWideWeb();
  if (!wide) return children;
  return (
    <View style={styles.wideOuter}>
      <View style={styles.wideInner}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { color: colors.text, fontSize: 20, fontFamily: fonts.display, marginBottom: 8 },
  body: { color: colors.textMuted, fontSize: 15, textAlign: "center", lineHeight: 22 },
  wideOuter: { flex: 1, backgroundColor: colors.outer, alignItems: "center" },
  wideInner: {
    flex: 1,
    width: "100%",
    maxWidth: WIDE_MAX_WIDTH,
    backgroundColor: colors.bg,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});

// Sentry: yakalanmamış hatalar ve çökmeler (anahtar yoksa etkisiz).
export default Sentry.wrap(RootLayout);
