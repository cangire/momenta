import { act, renderHook } from "@testing-library/react-native";

import { useSettled } from "@/lib/use-debounced";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("yazma durunca bir kez değişir; yarım kelimeler atlanır, istenince beklemez", async () => {
  const { result, rerender } = await renderHook(({ v }: { v: string }) => useSettled(v, 700), {
    initialProps: { v: "" },
  });
  await rerender({ v: "yü" });
  await act(async () => jest.advanceTimersByTime(500));
  await rerender({ v: "yüzük" });
  await act(async () => jest.advanceTimersByTime(500));
  expect(result.current[0]).toBe("");
  await act(async () => jest.advanceTimersByTime(200));
  expect(result.current[0]).toBe("yüzük");

  await rerender({ v: "yüzükler" });
  await act(async () => result.current[1]("yüzükler"));
  expect(result.current[0]).toBe("yüzükler");
});
