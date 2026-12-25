import { act, renderHook } from "@testing-library/react-native";

import { useScrollTop, useTabRepress } from "@/lib/use-scroll-top";

let mockPress: () => void = () => {};
let mockFocused = true;
const mockNavigation = {
  addListener: (_: string, cb: () => void) => {
    mockPress = cb;
    return () => {};
  },
  isFocused: () => mockFocused,
};
jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => false }));

const scrollTo = jest.fn();
const list = { getScrollResponder: () => ({ scrollTo }) };
const at = (y: number) => ({ nativeEvent: { contentOffset: { y } } }) as never;

beforeEach(() => {
  scrollTo.mockClear();
  mockFocused = true;
});

it("aşağıdayken sekmeye basınca başa döner, baştayken ikinci işi yapar", async () => {
  const onTop = jest.fn();
  const { result } = await renderHook(() => useTabRepress(onTop));
  await act(async () => {
    result.current.list.ref(list);
    result.current.list.onScroll(at(900));
  });
  mockPress();
  expect(scrollTo).toHaveBeenCalledWith({ x: 0, y: 0, animated: true });
  expect(onTop).not.toHaveBeenCalled();
  await act(async () => result.current.list.onScroll(at(0)));
  mockPress();
  expect(onTop).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

it("başka sekmeden gelirken liste kaldığı yerde kalır", async () => {
  const onTop = jest.fn();
  const { result } = await renderHook(() => useTabRepress(onTop));
  await act(async () => {
    result.current.list.ref(list);
    result.current.list.onScroll(at(900));
  });
  mockFocused = false;
  mockPress();
  expect(scrollTo).not.toHaveBeenCalled();
  expect(onTop).not.toHaveBeenCalled();
});

it("yukarı çık düğmesi yalnızca uzun kaydırınca çıkar; liste değişince kalkar", async () => {
  const { result } = await renderHook(() => useScrollTop());
  await act(async () => result.current.list.onScroll(at(600)));
  expect(result.current.far).toBe(false);
  await act(async () => result.current.list.onScroll(at(3000)));
  expect(result.current.far).toBe(true);
  await act(async () => result.current.list.ref(list));
  expect(result.current.far).toBe(false);
  expect(result.current.atTop()).toBe(true);
});
