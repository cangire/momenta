import AsyncStorage from "@react-native-async-storage/async-storage";

import { takeFindFriendsPrompt } from "@/lib/find-friends";

beforeEach(() => AsyncStorage.clear());

it("Arkadaşlarını bul her kullanıcıya yalnızca bir kez kendiliğinden açılır", async () => {
  expect(await takeFindFriendsPrompt("u1")).toBe(true);
  expect(await takeFindFriendsPrompt("u1")).toBe(false);
  // Aynı cihazda başka hesap: onun ilk seferi ayrı sayılır.
  expect(await takeFindFriendsPrompt("u2")).toBe(true);
});
