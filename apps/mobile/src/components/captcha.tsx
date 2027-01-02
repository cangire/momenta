import { useEffect, useId, useState } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { Pressable } from "@/components/pressable";
import { themeMode } from "@/lib/theme";
import { colors } from "@/constants/colors";
import { getLocale, t } from "@/lib/i18n";

const CAPTCHA_THEME = themeMode === "day" ? "light" : "dark";

/**
 * Bot koruması: Cloudflare Turnstile. Supabase Auth'ta CAPTCHA açıkken giriş, kayıt ve şifre sıfırlama isteklerine
 * `captchaToken` eklenmesi gerekir. Site anahtarı (herkese açık) EXPO_PUBLIC_TURNSTILE_SITE_KEY'den gelir; yoksa
 * bileşen hiçbir şey çizmez ve akış CAPTCHA'sız sürer. Jeton tek kullanımlıktır: her istekten sonra `key`
 * değiştirilerek yenisi alınır.
 *
 * Turnstile alan adını denetler: telefonda sayfa CAPTCHA_HOST adresindeymiş gibi yüklenir (Cloudflare'de bu alan
 * adı ve geliştirme için localhost tanımlı olmalı).
 */
export const CAPTCHA_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const captchaEnabled = CAPTCHA_SITE_KEY.length > 0;
const CAPTCHA_HOST = "https://cangires-team-momenta.expo.app";

type Props = { onToken: (token: string | null) => void };

/**
 * Telefondaki küçük doğrulama kutusunda (310×70) yalnızca Turnstile'ın kendisi yüklenir. Kutudaki menü / "Gizlilik",
 * "Şartlar", "Sorun giderme" bağlantıları kutunun içinde açılırsa sayfa sığmaz ve giriş ekranı karışır; bunlar
 * telefonun tarayıcısında açılır. Turnstile'ın iç çerçeveleri (challenges.cloudflare.com) serbest.
 */
export function shouldLoadInCaptcha(url: string, isTopFrame: boolean | undefined): boolean {
  if (isTopFrame === false) return true;
  if (url === "about:blank" || url.startsWith("data:")) return true;
  return url === CAPTCHA_HOST || url.startsWith(`${CAPTCHA_HOST}/`);
}

function openOutside(url: string) {
  if (/^https?:\/\//.test(url)) Linking.openURL(url).catch(() => {});
}

export function Captcha({ onToken }: Props) {
  if (!captchaEnabled) return null;
  return Platform.OS === "web" ? <WebCaptcha onToken={onToken} /> : <NativeCaptcha onToken={onToken} />;
}

/** Kutu bu sürede çizilmezse (ağ yavaş, betik yüklenmedi) "Tekrar dene" gösterilir. */
export const CAPTCHA_READY_TIMEOUT_MS = 10000;

export type CaptchaMessage = { kind: "token"; token: string | null } | { kind: "ready" } | { kind: "error" };

/** Kutudaki sayfanın gönderdiği iletiyi okur: jeton, kutu çizildi ya da Turnstile hatası. */
export function parseCaptchaMessage(data: string): CaptchaMessage {
  try {
    const m = JSON.parse(data) as { token?: string | null; ready?: boolean; error?: boolean };
    if (m.error) return { kind: "error" };
    if (m.ready) return { kind: "ready" };
    return { kind: "token", token: m.token ?? null };
  } catch {
    return { kind: "error" };
  }
}

function NativeCaptcha({ onToken }: Props) {
  // Kutu ara sıra yüklenmiyor (Android'de özellikle): hata ya da zaman aşımında boş kutu yerine "Tekrar dene".
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => setFailed(true), CAPTCHA_READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [attempt, ready, failed]);

  const retry = () => {
    onToken(null);
    setReady(false);
    setFailed(false);
    setAttempt((a) => a + 1);
  };

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:transparent;display:flex;justify-content:center}</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onl&render=explicit" async defer
onerror="post({error:true})"></script>
</head><body><div id="w"></div><script>
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function onl(){turnstile.render('#w',{sitekey:${JSON.stringify(CAPTCHA_SITE_KEY)},theme:'${CAPTCHA_THEME}',
language:${JSON.stringify(getLocale())},callback:function(t){post({token:t})},
'expired-callback':function(){post({token:null})},'error-callback':function(){post({error:true})}});post({ready:true})}
</script></body></html>`;
  return (
    <View style={styles.native}>
      <View style={styles.box}>
        <WebView
          key={attempt}
          testID="captcha-web"
          source={{ html, baseUrl: CAPTCHA_HOST }}
          style={styles.web}
          originWhitelist={["*"]}
          scrollEnabled={false}
          javaScriptEnabled
          // Android WebView üçüncü taraf çerezleri varsayılan olarak engelliyor; Turnstile'ın iç çerçevesi
          // (challenges.cloudflare.com) bunlar olmadan ara sıra doğrulamayı bitiremiyor.
          thirdPartyCookiesEnabled
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(r) => {
            if (shouldLoadInCaptcha(r.url, r.isTopFrame)) return true;
            openOutside(r.url);
            return false;
          }}
          onOpenWindow={(e) => openOutside(e.nativeEvent.targetUrl)}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
          onMessage={(e) => {
            const m = parseCaptchaMessage(e.nativeEvent.data);
            if (m.kind === "ready") setReady(true);
            else if (m.kind === "error") {
              onToken(null);
              setFailed(true);
            } else {
              setReady(true);
              onToken(m.token);
            }
          }}
        />
      </View>
      {failed ? (
        <Pressable testID="captcha-retry" onPress={retry} hitSlop={8} accessibilityRole="button">
          <Text style={styles.retry}>
            {t("signIn.captchaFailed")} <Text style={styles.retryLink}>{t("common.retry")}</Text>
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

function WebCaptcha({ onToken }: Props) {
  const id = `captcha-${useId().replace(/:/g, "")}`;
  useEffect(() => {
    let widget: string | null = null;
    let cancelled = false;
    const w = window as unknown as { turnstile?: TurnstileApi };
    const render = () => {
      const el = document.getElementById(id);
      if (cancelled || !el || !w.turnstile) return;
      widget = w.turnstile.render(el, {
        sitekey: CAPTCHA_SITE_KEY,
        theme: CAPTCHA_THEME,
        language: getLocale(),
        callback: (t: string) => onToken(t),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
      });
    };
    if (w.turnstile) render();
    else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = render;
      document.head.appendChild(s);
    }
    return () => {
      cancelled = true;
      if (widget && w.turnstile) w.turnstile.remove(widget);
    };
  }, [id, onToken]);
  // Webde kutu menü / sorun giderme açılınca büyüyebilir: sabit yükseklik yerine en az 70, form aşağı kayar
  // (altındaki "Giriş yap" düğmesinin üstüne taşmaz).
  return <View nativeID={id} style={styles.webBox} />;
}

const styles = StyleSheet.create({
  native: { gap: 6 },
  box: { height: 70, alignItems: "center", justifyContent: "center", marginTop: 4 },
  retry: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  retryLink: { color: colors.accent, fontWeight: "700" },
  webBox: { minHeight: 70, alignItems: "center", justifyContent: "center", marginTop: 4, overflow: "visible" },
  web: { width: 310, height: 70, backgroundColor: "transparent" },
});
