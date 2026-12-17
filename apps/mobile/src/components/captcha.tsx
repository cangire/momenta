import { useEffect, useId } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

import { getLocale } from "@/lib/i18n";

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

function NativeCaptcha({ onToken }: Props) {
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:transparent;display:flex;justify-content:center}</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onl&render=explicit" async defer></script>
</head><body><div id="w"></div><script>
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function onl(){turnstile.render('#w',{sitekey:${JSON.stringify(CAPTCHA_SITE_KEY)},theme:'dark',
language:${JSON.stringify(getLocale())},callback:function(t){post({token:t})},
'expired-callback':function(){post({token:null})},'error-callback':function(){post({token:null})}})}
</script></body></html>`;
  return (
    <View style={styles.box}>
      <WebView
        source={{ html, baseUrl: CAPTCHA_HOST }}
        style={styles.web}
        originWhitelist={["*"]}
        scrollEnabled={false}
        javaScriptEnabled
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(r) => {
          if (shouldLoadInCaptcha(r.url, r.isTopFrame)) return true;
          openOutside(r.url);
          return false;
        }}
        onOpenWindow={(e) => openOutside(e.nativeEvent.targetUrl)}
        onMessage={(e) => {
          try {
            const m = JSON.parse(e.nativeEvent.data) as { token?: string | null };
            onToken(m.token ?? null);
          } catch {
            onToken(null);
          }
        }}
      />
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
        theme: "dark",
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
  box: { height: 70, alignItems: "center", justifyContent: "center", marginTop: 4 },
  webBox: { minHeight: 70, alignItems: "center", justifyContent: "center", marginTop: 4, overflow: "visible" },
  web: { width: 310, height: 70, backgroundColor: "transparent" },
});
