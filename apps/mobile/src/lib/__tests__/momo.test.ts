import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { momoState, setMomoHidden, useMomoHidden } from "@/lib/momo";
import { emitFinished } from "@/lib/finished-event";

const at = (hour: number) => new Date(2027, 0, 5, hour, 30);

it("gece yarısından altıya kadar uyur, gündüz bekler", () => {
  expect([0, 5, 6, 14, 23].map((h) => momoState(at(h)).mood)).toEqual(["sleep", "sleep", "idle", "idle", "idle"]);
});

it("bir şey bitince iki saat sevinir (gece de), her bitirmede cümlesi değişir", () => {
  jest.useFakeTimers({ now: at(1) });
  emitFinished();
  const first = momoState(at(1));
  expect(first.mood).toBe("happy");
  emitFinished();
  expect(momoState(at(1)).turn).toBe(first.turn + 1);
  expect(momoState(at(2)).mood).toBe("happy");
  expect(momoState(at(4)).mood).toBe("sleep");
  jest.useRealTimers();
});

it("tercih okunana kadar bilinmiyor; kapatınca her yerde kapanır ve cihazda kalır", async () => {
  const { result } = await renderHook(() => useMomoHidden());
  await waitFor(() => expect(result.current).toBe(false));
  await act(async () => setMomoHidden(true));
  expect(result.current).toBe(true);
  expect(await AsyncStorage.getItem("momenta.momoHidden")).toBe("1");
  await act(async () => setMomoHidden(false));
  expect(result.current).toBe(false);
});
