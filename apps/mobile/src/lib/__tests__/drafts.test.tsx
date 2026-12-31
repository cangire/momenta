import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useState } from "react";

import { clearDrafts, draftKey, loadDraft, saveDraft, useDraft } from "@/lib/drafts";

const KEY = draftKey("me", "post");
beforeEach(() => AsyncStorage.clear());

const useField = (key: string | null, initial = "") => {
  const [value, setValue] = useState(initial);
  const restored = useDraft(key, value, setValue);
  return { value, setValue, restored };
};

it("yazılan saklanır, ekran yeniden açılınca geri gelir", async () => {
  const first = await renderHook(() => useField(KEY));
  await act(async () => {});
  await act(async () => first.result.current.setValue("Yarım yazı"));
  await first.unmount();
  const again = await renderHook(() => useField(KEY));
  await waitFor(() => expect(again.result.current.value).toBe("Yarım yazı"));
  expect(again.result.current.restored).toBe(true);
});

it("alan boşalınca (gönderilince) taslak silinir", async () => {
  await saveDraft(KEY, "eski");
  const f = await renderHook(() => useField(KEY));
  await waitFor(() => expect(f.result.current.value).toBe("eski"));
  await act(async () => f.result.current.setValue(""));
  await waitFor(async () => expect(await loadDraft(KEY)).toBe(""));
});

it("taslak gelmeden yazılmış olan ezilmez", async () => {
  await saveDraft(KEY, "eski");
  const f = await renderHook(() => useField(KEY, "yeni"));
  await waitFor(async () => expect(await loadDraft(KEY)).toBe("yeni"));
  expect(f.result.current.value).toBe("yeni");
  expect(f.result.current.restored).toBe(false);
});

it("anahtar yokken saklanmaz", async () => {
  const f = await renderHook(() => useField(null));
  await act(async () => f.result.current.setValue("x"));
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});

it("iki haftadan eskisi gelmez; çıkışta yalnızca taslaklar silinir", async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify({ text: "çok eski", at: Date.now() - 15 * 86_400_000 }));
  expect(await loadDraft(KEY)).toBe("");
  await AsyncStorage.setItem("baska", "1");
  await saveDraft(draftKey("me", "chat:u2"), "selam");
  await clearDrafts();
  expect(await AsyncStorage.getAllKeys()).toEqual(["baska"]);
});
