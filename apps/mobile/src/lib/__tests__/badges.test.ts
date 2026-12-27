import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  badgesOf,
  badgeYears,
  editionOf,
  shapeOf,
  getFinishesByYear,
  takeNewBadges,
  topBadges,
  type YearFinish,
} from "@/lib/badges";
import { emitFinished, holdFinished, onFinished } from "@/lib/finished-event";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

const f = (type: string, items: number, year = 2026) => ({ type, items, year }) as YearFinish;
const of = (...list: YearFinish[]) => badgesOf(list, 2026);
const ids = (list: { id: string }[]) => list.map((b) => b.id);

beforeEach(() => AsyncStorage.clear());

it("yalnızca o yıl sayılır, kitap ve sesli kitap toplanır", () => {
  const earned = of(f("book", 15), f("audiobook", 5), f("book", 90, 2025), f("movie", 4)).filter((b) => b.earned);
  expect(ids(earned)).toEqual(["2026:book:5", "2026:book:20", "2026:explorer:3"]);
});

it("profilde her konunun en yükseği görünür", () => {
  expect(topBadges(of(f("movie", 60), f("game", 4))).map((b) => b.emoji)).toEqual(["🎥", "🎮"]);
});

it("yıllar: bu yıl hep başta, geçmişte yalnızca rozetli yıllar, 2026 öncesi hiç yok", () => {
  expect(badgeYears([f("game", 29, 2020), f("game", 12, 2025)], 2026)).toEqual([2026]);
  expect(badgeYears([f("game", 9, 2025), f("game", 7, 2026), f("game", 1, 2027), f("game", 17, 2028)], 2029)).toEqual([
    2029, 2028, 2026,
  ]);
});

it("ilk açılışta kutlama çıkmaz, sonra her rozet bir kez; yeni yıl aynı rozeti yeniden açar", async () => {
  expect(await takeNewBadges("u", of(f("book", 19)))).toEqual([]);
  expect(ids(await takeNewBadges("u", of(f("book", 20))))).toEqual(["2026:book:20"]);
  expect(await takeNewBadges("u", of(f("book", 19)))).toEqual([]);
  expect(await takeNewBadges("u", of(f("book", 20)))).toEqual([]);
  expect(ids(await takeNewBadges("u", badgesOf([f("book", 5, 2027)], 2027)))).toEqual(["2027:book:5"]);
});

it("sunucuda henüz yoksa null döner", async () => {
  mockDb.respond("rpc:finishes_by_year", { error: { message: "yok" } });
  expect(await getFinishesByYear("u")).toBeNull();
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

it("her yılın çerçevesi komşu yıldan farklı, eski yıllar da çalışır", () => {
  for (let y = 2010; y < 2040; y++) expect(shapeOf(y)).not.toBe(shapeOf(y + 1));
  expect([shapeOf(2026), shapeOf(2027)]).toEqual(["circle", "shield"]);
});

it("2027'nin emojileri 2026'dakilerle hiç çakışmaz; eski yıllar 2026 takımını kullanır", () => {
  const emojis = (y: number) => badgesOf([], y).map((b) => b.emoji);
  expect(new Set([...emojis(2026), ...emojis(2027)]).size).toBe(64);
  expect([editionOf(2020), editionOf(2026), editionOf(2027), editionOf(2031)]).toEqual([
    "y2026",
    "y2026",
    "y2027",
    "y2027",
  ]);
});
