import { act, renderHook } from "@testing-library/react-native";

import { useStickToEnd } from "@/lib/use-stick-to-end";

const scrollToEnd = jest.fn();
const at = (y: number, height = 2000) =>
  ({
    nativeEvent: { contentOffset: { y }, contentSize: { height }, layoutMeasurement: { height: 600 } },
  }) as never;

async function chat() {
  const hook = await renderHook(({ id }: { id: string }) => useStickToEnd(id), { initialProps: { id: "m1" } });
  hook.result.current.list.ref({ getScrollResponder: () => ({ scrollToEnd }) });
  await act(async () => hook.result.current.list.onScroll(at(1400)));
  scrollToEnd.mockClear();
  return hook;
}

it("sondayken yeni mesajla sona kayar; liste uzayınca kopmaz", async () => {
  const { result } = await chat();
  await act(async () => result.current.list.onScroll(at(1400, 3000)));
  await act(async () => result.current.list.onContentSizeChange());
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  expect(result.current.away).toBe(false);
});

it("eski mesajları okurken yerinde kalır, yeni mesajı haber verir", async () => {
  const { result, rerender } = await chat();
  await act(async () => result.current.list.onScroll(at(500)));
  expect(result.current.away).toBe(true);
  expect(result.current.fresh).toBe(false);
  await rerender({ id: "m2" });
  await act(async () => result.current.list.onContentSizeChange());
  expect(scrollToEnd).not.toHaveBeenCalled();
  expect(result.current.fresh).toBe(true);
  await act(async () => result.current.toEnd());
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  expect(result.current.away).toBe(false);
  await act(async () => result.current.list.onContentSizeChange());
  expect(scrollToEnd).toHaveBeenCalledTimes(2);
});
