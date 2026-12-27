import { t } from "@/lib/i18n";
import { repeatBadges, type Repeat } from "@/lib/repeat-badges";
import { repeatTitleOf } from "@/lib/repeat-titles";
import tr from "@/locales/tr";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const repeat = (p: Partial<Repeat> = {}): Repeat => ({
  media_id: "m",
  type: "movie",
  title: "Bir Film",
  names: ["Bir Film"],
  year: 2020,
  times: 2,
  ...p,
});

it("2, 3, 5 ve 10. kezde basamak atlar; arada rozet kimliği değişmez", () => {
  const at = (times: number) => repeatBadges([repeat({ times })]).map((b) => [b.id, b.level]);
  expect(at(1)).toEqual([]);
  expect(at(2)).toEqual([["again:m:2", 0]]);
  expect(at(4)).toEqual([["again:m:3", 1]]);
  expect(at(9)).toEqual([["again:m:5", 2]]);
  expect(at(25)).toEqual([["again:m:10", 3]]);
});

it("sevilen yapım kendi adını ve emojisini alır, diğerleri genel rozeti", () => {
  const [friends, film] = repeatBadges([
    repeat({ type: "tv", title: "Friends", names: ["Friends", "Sıkı Dostlar"], year: 1994, times: 5 }),
    repeat(),
  ]);
  expect(friends).toMatchObject({ name: t("badges.repeat.titles.friends"), emoji: "☕" });
  expect(friends.detail).toBe(t("badges.repeat.times", { title: "Friends", count: 5 }));
  expect(film.name).toBe(t("badges.repeat.levels.l0"));
});

it("ad, tür ve yıl birlikte tutmalı", () => {
  const key = (type: Repeat["type"], name: string, year: number | null) =>
    repeatTitleOf({ type, names: [name], year })?.key;
  expect(key("tv", "Avrupa Yakası", 2004)).toBe("avrupaYakasi");
  expect(key("tv", "AVRUPA YAKASI", null)).toBe("avrupaYakasi");
  expect(key("tv", "The Office", 2005)).toBe("office");
  expect(key("tv", "Hatırla Sevgili", 2006)).toBe("hatirlaSevgili");
  expect(key("tv", "İKİNCİ BAHAR", 1998)).toBe("ikinciBahar");
  expect(key("tv", "Diriliş: Ertuğrul", 2014)).toBe("dirilis");
  expect(key("tv", "Prens", 2023)).toBe("prens");
  expect(key("movie", "Arka Sokaklar", 1963)).toBeUndefined();
  expect(key("movie", "Düğün Dernek 2: Sünnet", 2015)).toBeUndefined();
  // İngiliz uyarlaması, devam filmi ve aynı adlı film ayrı yapımlar.
  expect(key("tv", "The Office", 2001)).toBeUndefined();
  expect(key("movie", "Baba II", 1974)).toBeUndefined();
  expect(key("movie", "Leyla ile Mecnun", 1983)).toBeUndefined();
  // Yalnızca Latin dışı harfli adlar birbirine karışmaz.
  expect(key("anime", "進撃の巨人", 2013)).toBeUndefined();
});

it("özel adlar birbirinden farklı", () => {
  const names = Object.values(tr.badges.repeat.titles);
  expect(new Set(names).size).toBe(names.length);
});
