import { SAMPLE_GUIDES } from "@/data/sample-guides";
import { allGuides, BANDS, browse, guideFromRow, isRealistic, perPersonTry } from "@/lib/guides";
import { BUNDLED_RATES as R } from "@/lib/money";
import { tripFromGuide } from "@/lib/trips";

const all = { cityId: null, band: 0, length: 0 };
const paris = { ...all, cityId: "paris" };

it("örnek gezginler yalnızca geliştirmede; hepsi kontrolden geçer ve örnek diye işaretli", () => {
  expect(allGuides(false).every((g) => g.by === null)).toBe(true);
  expect(allGuides(false)).toHaveLength(60);
  const shared = allGuides(true).filter((g) => g.by !== null);
  expect(shared).toHaveLength(SAMPLE_GUIDES.length);
  expect(shared.every((g) => g.sample)).toBe(true);
  expect(new Set(allGuides(true).map((g) => g.id)).size).toBe(allGuides(true).length);
});

it("Paris: yalnızca Paris, gezginler önce, ucuzdan pahalıya", () => {
  const { list, range } = browse(paris, R, allGuides(true));
  expect(list.every((g) => g.city.id === "paris")).toBe(true);
  const shared = list.filter((g) => g.by !== null);
  expect(list.slice(0, shared.length)).toEqual(shared);
  const prices = shared.map((g) => perPersonTry(g, R));
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
  expect(range).toMatchObject({ from: "travellers", count: shared.length, low: prices[0], high: prices.at(-1) });
});

it("fiyat ve süre süzgeci listeyi daraltır; fiyat süzgeci aralığı değiştirmez", () => {
  const guides = allGuides(true);
  const total = browse(all, R, guides).list.length;
  const parts = BANDS.slice(1).map((_, i) => browse({ ...all, band: i + 1 }, R, guides).list);
  expect(parts.reduce((n, p) => n + p.length, 0)).toBe(total);
  for (const g of browse({ ...paris, length: 3 }, R, guides).list) expect(g.days.length).toBeGreaterThanOrEqual(5);
  expect(browse({ ...paris, band: 2 }, R, guides).range).toEqual(browse(paris, R, guides).range);
});

it("üçten az gezgin varsa aralık bizim tahminimizdir", () => {
  expect(browse({ ...all, cityId: "roma" }, R, allGuides(true)).range).toMatchObject({ from: "estimate", count: 3 });
  expect(browse(paris, R, allGuides(false)).range?.from).toBe("estimate");
  expect(browse(all, R).range).toBeNull();
});

it("gerçekçi olmayan rehber elenir", () => {
  const row = SAMPLE_GUIDES.find((g) => g.city === "paris")!;
  const g = guideFromRow(row)!;
  // Bir günde bütün Paris: günde 8 durak, yol ve konaklama yok.
  expect(guideFromRow({ ...row, days: [[0, 1, 2, 3, 4, 5, 6, 7]], spent: { food: 20 } })).toBeNull();
  expect(guideFromRow({ ...row, spent: { transport: 10, lodging: 10, food: 10 } })).toBeNull();
  expect(guideFromRow({ ...row, spent: { ...row.spent, lodging: 99999 } })).toBeNull();
  expect(guideFromRow({ ...row, days: [[0], [99]] })).toBeNull();
  expect(isRealistic({ ...g, costs: { ...g.costs, food: undefined } })).toBe(false);
  expect(isRealistic({ ...g, days: [...g.days, []] })).toBe(false);
  expect(isRealistic({ ...g, days: [g.days[0], g.days[0]] })).toBe(false);
});

it("kopya: duraklar gelir, başkasının masrafı gelmez", () => {
  const g = browse(paris, R, allGuides(true)).list[0];
  const t = tripFromGuide(g);
  expect(t.days.map((d) => d.map((s) => s.name))).toEqual(g.days.map((d) => d.map((p) => p.name)));
  expect(t.expenses).toEqual([]);
  expect(t.people).toBe(g.people);
});
