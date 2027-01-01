import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MomoTopic } from "@/lib/momo-topic";
import { DAILY, momoSays, GAP_MS, momentLine, takeTurn, WAIT_MS } from "@/lib/momo-says";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
const mockInvoke = jest.fn();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return { ...mockDb.supabase, functions: { invoke: mockInvoke } };
  },
}));

const moment = (kind: MomoTopic["kind"], episode?: number, finale?: number): MomoTopic => ({
  mediaId: "m1",
  kind,
  episode,
  finale,
  topic: kind,
  said: ["Eski."],
});

beforeEach(async () => {
  mockDb.reset();
  mockInvoke.mockReset();
  await AsyncStorage.clear();
});

it("günde en çok 5 söz, aralarında en az 10 dakika; ertesi gün yeniden başlar", async () => {
  const start = new Date(2027, 0, 5, 10, 0).getTime();
  const turns: (number | null)[] = [];
  for (let i = 0; i < DAILY + 2; i++) turns.push(await takeTurn(new Date(start + i * GAP_MS)));
  expect(turns).toEqual([1, 2, 3, 4, 5, null, null]);
  expect(await takeTurn(new Date(2027, 0, 6, 9, 0))).toBe(1);
  expect(await takeTurn(new Date(2027, 0, 6, 9, 5))).toBeNull();
});

it("yapay zekânın cümlesi varsa o söylenir", async () => {
  mockInvoke.mockResolvedValue({ data: { line: "Battaniye hazır." }, error: null });
  mockDb.respond("from:media_items", { data: { title: "Gece Vapuru", type: "movie" } });
  expect(await momoSays(moment("in_progress"), 1)).toEqual({ text: "Battaniye hazır.", ai: true, type: "movie" });
  expect(mockInvoke).toHaveBeenCalledWith("momo", {
    body: { mediaId: "m1", kind: "in_progress", season: undefined, said: ["Eski."] },
  });
});

it("yapay zekâ cevap vermezse, hata verirse ya da gecikirse hazır cümle söylenir", async () => {
  const media = () => mockDb.respond("from:media_items", { data: { title: "Tuzlu Rüzgâr", type: "tv" } });
  const ready = { text: t("momo.says.episode2", { title: "Tuzlu Rüzgâr", n: 3 }), ai: false, type: "tv" };
  media();
  mockInvoke.mockResolvedValueOnce({ data: { line: null }, error: null });
  expect(await momoSays(moment("progress", 3), 1)).toEqual(ready);
  media();
  mockInvoke.mockRejectedValueOnce(new Error("ağ"));
  expect(await momoSays(moment("progress", 3), 1)).toEqual(ready);
  media();
  jest.useFakeTimers();
  mockInvoke.mockReturnValueOnce(new Promise(() => {}));
  const late = momoSays(moment("progress", 3), 1);
  await jest.advanceTimersByTimeAsync(WAIT_MS);
  expect(await late).toEqual(ready);
  jest.useRealTimers();
});

it("hazır cümle türe uyar; bölüm numarası yalnızca dizi ve animede", () => {
  expect(momentLine(moment("progress", 3), "tv", 2)).toBe("momo.says.episode1");
  expect(momentLine(moment("progress", 10, 2), "tv", 1)).toBe("momo.says.season2");
  expect(momentLine(moment("progress", 3), "novel", 2)).toBe("momo.says.going.read");
  expect(momentLine(moment("in_progress"), "game", 1)).toBe("momo.says.started.play");
  expect(momentLine(moment("completed", 8), "music", 1)).toBe("momo.says.finished.listen");
});
