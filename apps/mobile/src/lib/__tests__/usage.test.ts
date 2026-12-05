import { flushEvents, screenEventName, trackEvent } from "@/lib/usage";

const mockRpc = jest.fn((..._a: unknown[]) => Promise.resolve({ error: null }));
jest.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a) },
}));
jest.mock("@/lib/sentry", () => ({ Sentry: { captureException: jest.fn() } }));

beforeEach(() => mockRpc.mockClear());

describe("screenEventName", () => {
  it("grupları atar, dinamik parçaları şablon olarak bırakır", () => {
    expect(screenEventName(["(app)", "(tabs)", "search"])).toBe("screen:search");
    expect(screenEventName(["(app)", "media", "[id]"])).toBe("screen:media/[id]");
    expect(screenEventName([])).toBe("screen:index");
  });
});

describe("trackEvent", () => {
  it("olayları toplayıp tek istekle gönderir", async () => {
    trackEvent("screen:search");
    trackEvent("screen:search");
    trackEvent("action:menu.media");
    await flushEvents();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("track_events", {
      p_platform: expect.any(String),
      p_events: { "screen:search": 2, "action:menu.media": 1 },
    });
  });

  it("bekleyen olay yoksa istek atmaz", async () => {
    await flushEvents();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
