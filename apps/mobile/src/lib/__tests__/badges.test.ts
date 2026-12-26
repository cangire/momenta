import AsyncStorage from "@react-native-async-storage/async-storage";

import { badgesOf, takeNewBadges, topBadges } from "@/lib/badges";
import { emitFinished, holdFinished, onFinished } from "@/lib/finished-event";
import type { LibraryStatRow } from "@/lib/profile";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const row = (type: string, items: number, status = "completed") =>
  ({ type, status, items, owned: false, playtime_minutes: 0 }) as unknown as LibraryStatRow;
const ids = (list: { id: string }[]) => list.map((b) => b.id);

beforeEach(() => AsyncStorage.clear());

it("yalnızca bitirilenler sayılır, kitap ve sesli kitap toplanır", () => {
  const earned = badgesOf([row("book", 15), row("audiobook", 5), row("book", 90, "planned"), row("movie", 9)]).filter(
    (b) => b.earned,
  );
  expect(ids(earned)).toEqual(["book:5", "book:20", "explorer:3"]);
});

it("profilde her konunun en yükseği görünür", () => {
  expect(topBadges(badgesOf([row("movie", 120), row("game", 6)])).map((b) => b.emoji)).toEqual(["🎥", "🎮"]);
});

it("eski kullanıcıya ilk açılışta kutlama çıkmaz, sonra her rozet bir kez kutlanır", async () => {
  expect(await takeNewBadges("u", badgesOf([row("book", 19)]))).toEqual([]);
  expect(ids(await takeNewBadges("u", badgesOf([row("book", 20)])))).toEqual(["book:20"]);
  expect(await takeNewBadges("u", badgesOf([row("book", 19)]))).toEqual([]);
  expect(await takeNewBadges("u", badgesOf([row("book", 20)]))).toEqual([]);
});

it("pencere açıkken kutlama bekler, kapanınca bir kez gelir", () => {
  const seen = jest.fn();
  const stop = onFinished(seen);
  const release = holdFinished();
  emitFinished();
  emitFinished();
  expect(seen).not.toHaveBeenCalled();
  release();
  release();
  expect(seen).toHaveBeenCalledTimes(1);
  stop();
  emitFinished();
  expect(seen).toHaveBeenCalledTimes(1);
});
