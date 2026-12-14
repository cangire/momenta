import AsyncStorage from "@react-native-async-storage/async-storage";

import { getTitleMode, loadTitleMode, onTitleModeChange, setTitleMode } from "@/lib/title-mode";

beforeEach(async () => {
  await AsyncStorage.clear();
  await setTitleMode("auto");
});

it("varsayılan auto; seçim saklanır ve dinleyicilere bildirilir", async () => {
  expect(getTitleMode()).toBe("auto");
  const seen: string[] = [];
  const off = onTitleModeChange((m) => seen.push(m));
  await setTitleMode("local");
  await setTitleMode("local"); // aynı değer: bildirim yok
  off();
  await setTitleMode("original"); // dinleyici kalktı
  expect(seen).toEqual(["local"]);
  expect(await AsyncStorage.getItem("momenta.titleMode")).toBe("original");
});

it("açılışta kayıtlı seçim yüklenir; bozuk değer auto kalır", async () => {
  await AsyncStorage.setItem("momenta.titleMode", "local");
  expect(await loadTitleMode()).toBe("local");
  await setTitleMode("auto");
  await AsyncStorage.setItem("momenta.titleMode", "bogus");
  expect(await loadTitleMode()).toBe("auto");
});
