import { renderHook } from "@testing-library/react-native";
import { Keyboard, TextInput, type ScrollViewInstance } from "react-native";

import { useRevealInput } from "@/lib/use-reveal-input";

let show: (e: unknown) => void;
const remove = jest.fn();
const scrollTo = jest.fn();
const scroll = { current: { scrollTo } as unknown as ScrollViewInstance };
const focusAt = (y: number) =>
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
    measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, y, 300, 50),
  } as never);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Keyboard, "addListener").mockImplementation(((_n: string, cb: (e: unknown) => void) => {
    show = cb;
    return { remove };
  }) as never);
});

it("klavyenin arkasında kalan kutuyu görünür alana kaydırır", async () => {
  const { result } = await renderHook(() => useRevealInput(scroll, 80));
  result.current.onScroll({ nativeEvent: { contentOffset: { y: 40 } } } as never);
  focusAt(600);
  show({ endCoordinates: { screenY: 500 } });
  // Kutunun altı 650, görünen alan 500 - 80 - 12 = 408: 242 kayar.
  expect(scrollTo).toHaveBeenCalledWith({ y: 282, animated: true });
});

it("zaten görünen kutuda sayfa oynamaz", async () => {
  await renderHook(() => useRevealInput(scroll, 80));
  focusAt(200);
  show({ endCoordinates: { screenY: 500 } });
  expect(scrollTo).not.toHaveBeenCalled();
});

it("kapalıyken dinlemez", async () => {
  await renderHook(() => useRevealInput(scroll, 80, false));
  expect(Keyboard.addListener).not.toHaveBeenCalled();
});
