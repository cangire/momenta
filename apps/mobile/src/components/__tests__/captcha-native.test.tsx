import { act, fireEvent, render, screen } from "@testing-library/react-native";

type WebViewProps = {
  testID?: string;
  thirdPartyCookiesEnabled?: boolean;
  onMessage: (e: { nativeEvent: { data: string } }) => void;
  onError: () => void;
};
const mockWebViews: WebViewProps[] = [];
jest.mock("react-native-webview", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return {
    WebView: (p: WebViewProps) => {
      mockWebViews.push(p);
      return <View testID={p.testID} />;
    },
  };
});

process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Captcha, CAPTCHA_READY_TIMEOUT_MS, parseCaptchaMessage } = require("@/components/captcha");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { t } = require("@/lib/i18n");

const last = () => mockWebViews[mockWebViews.length - 1];
const send = (m: object) => act(() => last().onMessage({ nativeEvent: { data: JSON.stringify(m) } }));

beforeEach(() => {
  mockWebViews.length = 0;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

it("kutudan gelen iletiler okunur", () => {
  expect(parseCaptchaMessage('{"token":"abc"}')).toEqual({ kind: "token", token: "abc" });
  expect(parseCaptchaMessage('{"token":null}')).toEqual({ kind: "token", token: null });
  expect(parseCaptchaMessage('{"ready":true}')).toEqual({ kind: "ready" });
  expect(parseCaptchaMessage('{"error":true}')).toEqual({ kind: "error" });
  expect(parseCaptchaMessage("bozuk")).toEqual({ kind: "error" });
});

it("Android'de üçüncü taraf çerezlere izin verilir", async () => {
  await render(<Captcha onToken={jest.fn()} />);
  expect(last().thirdPartyCookiesEnabled).toBe(true);
});

it("jeton gelince iletilir, tekrar dene görünmez", async () => {
  const onToken = jest.fn();
  await render(<Captcha onToken={onToken} />);
  await send({ ready: true });
  await send({ token: "abc" });
  await act(() => jest.advanceTimersByTime(CAPTCHA_READY_TIMEOUT_MS + 1));
  expect(onToken).toHaveBeenLastCalledWith("abc");
  expect(screen.queryByTestId("captcha-retry")).toBeNull();
});

it("kutu zamanında çizilmezse tekrar dene çıkar ve kutu yeniden yüklenir", async () => {
  const onToken = jest.fn();
  await render(<Captcha onToken={onToken} />);
  expect(screen.queryByTestId("captcha-retry")).toBeNull();
  await act(() => jest.advanceTimersByTime(CAPTCHA_READY_TIMEOUT_MS + 1));
  expect(screen.getByText(t("signIn.captchaFailed"), { exact: false })).toBeTruthy();
  const before = mockWebViews.length;
  await fireEvent.press(screen.getByTestId("captcha-retry"));
  expect(onToken).toHaveBeenLastCalledWith(null);
  expect(mockWebViews.length).toBeGreaterThan(before);
  expect(screen.queryByTestId("captcha-retry")).toBeNull();
});

it("Turnstile hata verirse jeton silinir ve tekrar dene çıkar", async () => {
  const onToken = jest.fn();
  await render(<Captcha onToken={onToken} />);
  await send({ ready: true });
  await send({ error: true });
  expect(onToken).toHaveBeenLastCalledWith(null);
  expect(screen.getByTestId("captcha-retry")).toBeTruthy();
});

it("sayfa yüklenemezse tekrar dene çıkar", async () => {
  await render(<Captcha onToken={jest.fn()} />);
  await act(() => last().onError());
  expect(screen.getByTestId("captcha-retry")).toBeTruthy();
});
