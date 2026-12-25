import { isOffline, requestFailed, requestSucceeded, setProbe } from "@/lib/network-status";

const probe = jest.fn();
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  jest.useFakeTimers();
  probe.mockReset();
  setProbe(probe);
  requestSucceeded();
});
afterEach(() => jest.useRealTimers());

it("tek istek düşünce doğrulanır: yoklama geçerse bağlantı var sayılır", async () => {
  probe.mockResolvedValue({});
  requestFailed(new TypeError("Network request failed"));
  await settle();
  expect(probe).toHaveBeenCalledTimes(1);
  expect(isOffline()).toBe(false);
});

it("yoklama da düşerse çevrimdışı; bağlantı dönünce kendiliğinden kalkar", async () => {
  probe.mockRejectedValueOnce(new TypeError("Network request failed")).mockResolvedValue({});
  requestFailed(new TypeError("Network request failed"));
  await settle();
  expect(isOffline()).toBe(true);
  jest.advanceTimersByTime(8_000);
  await settle();
  expect(isOffline()).toBe(false);
});

it("başarılı istek hemen kaldırır, iptal edilen istek sayılmaz", async () => {
  probe.mockRejectedValue(new TypeError("Network request failed"));
  requestFailed({ name: "AbortError" });
  await settle();
  expect(probe).not.toHaveBeenCalled();
  requestFailed(new TypeError("Network request failed"));
  await settle();
  expect(isOffline()).toBe(true);
  requestSucceeded();
  expect(isOffline()).toBe(false);
});
