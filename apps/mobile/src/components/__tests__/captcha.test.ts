import { shouldLoadInCaptcha } from "@/components/captcha";

jest.mock("react-native-webview", () => ({ WebView: () => null }));

const HOST = "https://cangires-team-momenta.expo.app";

it("kutunun kendi sayfası ve Turnstile'ın iç çerçeveleri kutuda yüklenir", () => {
  expect(shouldLoadInCaptcha(HOST, true)).toBe(true);
  expect(shouldLoadInCaptcha(`${HOST}/`, undefined)).toBe(true);
  expect(shouldLoadInCaptcha("about:blank", true)).toBe(true);
  expect(shouldLoadInCaptcha("https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x", false)).toBe(true);
});

it("menüdeki bağlantılar (gizlilik, şartlar, sorun giderme) kutuda açılmaz", () => {
  expect(shouldLoadInCaptcha("https://www.cloudflare.com/privacypolicy/", true)).toBe(false);
  expect(shouldLoadInCaptcha("https://developers.cloudflare.com/turnstile/troubleshooting/", undefined)).toBe(false);
  // Android isTopFrame vermez: ana çerçeve sayılır.
  expect(shouldLoadInCaptcha("https://www.cloudflare.com/website-terms/", undefined)).toBe(false);
  // Benzer ama farklı alan adı geçmez.
  expect(shouldLoadInCaptcha(`${HOST}.evil.example/`, true)).toBe(false);
});
