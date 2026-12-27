import { renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";

import { openEventName, screenSpeeds, useOpenTime } from "@/lib/open-time";
import { trackEvent } from "@/lib/usage";

jest.mock("@/lib/usage", () => ({ trackEvent: jest.fn() }));

const events = (counts: Record<string, number>) =>
  Object.entries(counts).map(([event, total]) => ({ event, total, ios: total, android: 0, web: 0 }));

beforeEach(() => jest.clearAllMocks());

it("süre dilime çevrilir; ad sayacın kabul ettiği biçimde", () => {
  expect(openEventName("library", 120)).toBe("open:library:300");
  expect(openEventName("media", 1500)).toBe("open:media:3000");
  expect(openEventName("home", 9000)).toBe("open:home:slow");
  expect(openEventName("home", 9000)).toMatch(/^[a-z0-9_:./()[\]-]{1,80}$/);
});

it("içerik gelince bir kez sayılır", async () => {
  const hook = await renderHook(({ ready }: { ready: boolean }) => useOpenTime("feed", ready), {
    initialProps: { ready: false },
  });
  expect(trackEvent).not.toHaveBeenCalled();
  await hook.rerender({ ready: true });
  await hook.rerender({ ready: false });
  await hook.rerender({ ready: true });
  expect(trackEvent).toHaveBeenCalledTimes(1);
  expect(trackEvent).toHaveBeenCalledWith(expect.stringMatching(/^open:feed:/));
});

it("beklerken uygulamadan çıkıldıysa sayılmaz", async () => {
  let change: (s: "background") => void = () => {};
  const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_, cb) => {
    change = cb as typeof change;
    return { remove: () => {} } as never;
  });
  const hook = await renderHook(({ ready }: { ready: boolean }) => useOpenTime("home", ready), {
    initialProps: { ready: false },
  });
  change("background");
  await hook.rerender({ ready: true });
  expect(trackEvent).not.toHaveBeenCalled();
  spy.mockRestore();
});

it("özet: yarısının altında kaldığı süre, yavaş oranı; en yavaş önce", () => {
  const list = screenSpeeds(
    events({
      "open:home:300": 6,
      "open:home:700": 4,
      "open:media:1500": 4,
      "open:media:6000": 3,
      "open:media:slow": 3,
      "screen:home": 99,
    }),
  );
  expect(list).toEqual([
    { screen: "media", total: 10, half: 6000, slowPercent: 60 },
    { screen: "home", total: 10, half: 300, slowPercent: 0 },
  ]);
  expect(screenSpeeds(events({ "open:feed:slow": 2 }))[0].half).toBeNull();
});
