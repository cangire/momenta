import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { denizState, setDenizHidden, useDenizHidden } from "@/lib/deniz";
import { emitFinished } from "@/lib/finished-event";

const at = (hour: number) => new Date(2027, 0, 5, hour, 30);

it("gece yarısından altıya kadar uyur, gündüz bekler", () => {
  expect([0, 5, 6, 14, 23].map((h) => denizState(at(h)).mood)).toEqual(["sleep", "sleep", "idle", "idle", "idle"]);
});

it("bir şey bitince iki saat sevinir (gece de), her bitirmede cümlesi değişir", () => {
  jest.useFakeTimers({ now: at(1) });
  emitFinished();
  const first = denizState(at(1));
  expect(first.mood).toBe("happy");
  emitFinished();
  expect(denizState(at(1)).turn).toBe(first.turn + 1);
  expect(denizState(at(2)).mood).toBe("happy");
  expect(denizState(at(4)).mood).toBe("sleep");
  jest.useRealTimers();
});

it("tercih okunana kadar bilinmiyor; kapatınca her yerde kapanır ve cihazda kalır", async () => {
  const { result } = await renderHook(() => useDenizHidden());
  await waitFor(() => expect(result.current).toBe(false));
  await act(async () => setDenizHidden(true));
  expect(result.current).toBe(true);
  expect(await AsyncStorage.getItem("momenta.denizHidden")).toBe("1");
  await act(async () => setDenizHidden(false));
  expect(result.current).toBe(false);
});
