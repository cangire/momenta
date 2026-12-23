import * as SentrySdk from "@sentry/react-native";

jest.mock("@sentry/react-native", () => ({ init: jest.fn(), mobileReplayIntegration: jest.fn() }));

it("ekran kaydı kapalı: sürekli ekran görüntüsü uygulamayı donduruyordu", () => {
  process.env.EXPO_PUBLIC_SENTRY_DSN = "https://a@b.ingest.sentry.io/1";
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    (jest.requireActual("@/lib/sentry") as typeof import("@/lib/sentry")).initSentry();
  });
  const opts = jest.mocked(SentrySdk.init).mock.calls[0]?.[0] as unknown as Record<string, unknown>;
  expect(opts).toBeDefined();
  expect(Object.keys(opts).filter((k) => /replay/i.test(k))).toEqual([]);
  expect(SentrySdk.mobileReplayIntegration).not.toHaveBeenCalled();
});
